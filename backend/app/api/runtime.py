import asyncio
import json
import re
from contextlib import suppress
from pathlib import Path
from typing import Literal
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from app.api.ai import ChatBody as AssistantChatBody, chat as assistant_chat
from app.api.deps import require_same_origin
from app.api.local_access import local_owner
from app.api.projects import get_project
from app.core.database import get_db
from app.models.ai import AIThread
from app.runtime.adapters import CodexAdapter, CursorAdapter
from app.runtime.claude import ClaudeAdapter
from app.runtime.transport import RuntimeErrorSafe
from app.runtime.state import RuntimeState, now, redact

state = RuntimeState()
adapters = {}
active = {}
loaded = set()
provider_types = {"codex": CodexAdapter, "claude": ClaudeAdapter, "cursor": CursorAdapter}
router = APIRouter(prefix="/api/runtime", dependencies=[Depends(local_owner)])
write = [Depends(require_same_origin)]


def adapter(provider, owner):
    if provider not in provider_types:
        raise HTTPException(404, "Unknown provider.")
    key = (owner, provider)
    if key not in adapters:
        adapters[key] = provider_types[provider](owner, state)
    return adapters[key]


def session_for(provider, sid, owner):
    session = state.sessions.get(sid)
    if not session or session["owner"] != owner or session["provider"] != provider:
        raise HTTPException(404, "Session not found.")
    return session


def forget_loaded(owner, provider):
    loaded.difference_update({k for k in loaded if k[:2] == (owner, provider)})


@router.get("/providers")
async def providers(user=Depends(local_owner)):
    return [adapter(p, user.id).info() for p in provider_types]


@router.get("/activity")
async def activity(user=Depends(local_owner)):
    return [state.public(s) for s in state.sessions.values() if s["owner"] == user.id and not s.get("hidden")]


@router.get("/approvals")
async def approvals(user=Depends(local_owner)):
    return [{k: v for k, v in row.items() if k not in {"request_id", "owner"}} for row in state.approvals.values() if row["owner"] == user.id]


class Decision(BaseModel):
    decision: Literal["approve", "reject"]
    option_id: str | None = None


@router.post("/approvals/{aid}", dependencies=write)
async def decide(aid: str, body: Decision, user=Depends(local_owner)):
    row = state.approvals.get(aid)
    if not row or row["owner"] != user.id:
        raise HTTPException(404, "Approval expired.")
    await adapter(row["provider"], user.id).decide(row, body.decision, body.option_id)
    state.approvals.pop(aid, None)
    session = state.sessions.get(row["session_id"])
    if session and session["status"] == "awaiting_approval":
        session["status"] = "running"
    return {"ok": True}


@router.get("/events")
async def events(request: Request, after: int = 0, user=Depends(local_owner)):
    owner = user.id
    async def stream():
        cursor = max(after, int(request.headers.get("last-event-id", "0") or 0))
        if cursor > state.sequence:
            cursor = 0
        while not await request.is_disconnected():
            state.changed.clear()
            for e in list(state.events):
                if e["seq"] > cursor and e["owner"] == owner:
                    yield f"id: {e['seq']}\ndata: {json.dumps(state.public(e))}\n\n"
            cursor = state.sequence
            try:
                await asyncio.wait_for(state.changed.wait(), 12)
            except TimeoutError:
                yield ": keepalive\n\n"
    return StreamingResponse(stream(), media_type="text/event-stream", headers={"X-Accel-Buffering": "no"})


@router.post("/{provider}/connect", dependencies=write)
async def connect(provider: str, user=Depends(local_owner), db=Depends(get_db)):
    a = adapter(provider, user.id)
    try:
        return await a.connect()
    except Exception as exc:
        await a.dispose()
        a.status = "connection_error"
        a.error = str(exc) if isinstance(exc, RuntimeErrorSafe) else "Connection failed. Check runtime installation, credentials and network access."
        raise HTTPException(409, a.error) from exc


@router.post("/{provider}/login", dependencies=write)
async def login(provider: str, user=Depends(local_owner)):
    a = adapter(provider, user.id)
    if not hasattr(a, "login"):
        raise HTTPException(409, "Configure an API key in Integrations.")
    return await a.login()


@router.post("/{provider}/disconnect", dependencies=write)
async def disconnect(provider: str, user=Depends(local_owner)):
    await adapter(provider, user.id).dispose()
    forget_loaded(user.id, provider)
    for aid, row in list(state.approvals.items()):
        if (row["owner"], row["provider"]) == (user.id, provider):
            state.approvals.pop(aid)
    return {"ok": True}


class SessionBody(BaseModel):
    project_id: str
    model: str | None = Field(default=None, max_length=160)
    mode: str = Field(default="ask", max_length=40)


class SharedConversationBody(SessionBody):
    provider: str = "codex"
    title: str | None = Field(default=None, max_length=160)


class SharedSwitchBody(BaseModel):
    provider: str
    model: str | None = Field(default=None, max_length=160)
    mode: str = Field(default="ask", max_length=40)
    confirm_context: bool = False


class SharedMessage(BaseModel):
    text: str = Field(min_length=1, max_length=50000)
    model: str | None = Field(default=None, max_length=160)
    mode: str = Field(default="ask", max_length=40)


class SharedAssistantMessage(BaseModel):
    text: str = Field(min_length=1, max_length=16000)
    paths: list[str] = Field(default_factory=list, max_length=8)


class SharedEdit(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=160)
    pinned: bool | None = None
    archived: bool | None = None
    hidden: bool | None = None


def validate_options(a, model, mode):
    a.assert_connected()
    if mode not in a.capabilities["modes"] or model and not any(m["id"] == model for m in a.models):
        raise HTTPException(422, "Choose an available mode and model.")


def shared_conversation_for(cid, owner):
    conversation = state.conversations.get(cid)
    if not conversation or conversation["owner"] != owner:
        raise HTTPException(404, "Conversation not found.")
    return conversation


def imported_messages(value, provider):
    rows = []
    if isinstance(value, dict):
        kind = str(value.get("type", ""))
        if kind == "agentMessage" and isinstance(value.get("text"), str):
            rows.append(("assistant", value["text"]))
        else:
            role = "user" if kind in {"userMessage", "user"} else "assistant" if kind == "assistant" else ""
            content = value.get("content") or ((value.get("message") or {}).get("content") if isinstance(value.get("message"), dict) else None)
            if role and content:
                text = content if isinstance(content, str) else "\n".join(str(item.get("text", "")) for item in content if isinstance(item, dict) and item.get("text")) if isinstance(content, list) else ""
                if text:
                    rows.append((role, text))
            else:
                for item in value.values():
                    rows.extend(imported_messages(item, provider))
    elif isinstance(value, list):
        for item in value:
            rows.extend(imported_messages(item, provider))
    return [{"role": role, "text": redact(text), "provider": provider, "timestamp": now()} for role, text in rows if text]


def migrate_sessions_to_shared(owner, project_id):
    changed = False
    for session in state.sessions.values():
        if session.get("owner") != owner or session.get("project_id") != project_id or session.get("hidden") or session.get("shared_conversation_id"):
            continue
        conversation = state.create_conversation(owner, project_id, session["cwd"], session["provider"], session["id"], session.get("title") or "Imported conversation")
        conversation["messages"] = [
            {"role": row.get("role", "assistant"), "text": redact(row.get("text", "")), "provider": session["provider"], "timestamp": row.get("timestamp") or now()}
            for row in session.get("messages", []) if row.get("text")
        ][-2000:]
        conversation["pinned"] = bool(session.get("pinned"))
        conversation["archived"] = bool(session.get("archived"))
        session["shared_conversation_id"] = conversation["id"]
        session["shared_synced_messages"] = len(session.get("messages", []))
        changed = True
    if changed:
        state.save()
        state.save_conversations()


@router.get("/conversations")
async def shared_conversations(project_id: str, user=Depends(local_owner), db=Depends(get_db)):
    project = get_project(db, user, project_id)
    for provider in provider_types:
        a = adapter(provider, user.id)
        if a.status == "connected":
            with suppress(Exception):
                for row in await a.list_sessions(project.path):
                    if row.get("cwd") and Path(row["cwd"]).resolve() == Path(project.path).resolve() and row["id"] not in state.sessions:
                        state.register(user.id, provider, row["id"], project.id, project.path, title=row.get("title") or "Imported conversation")
    migrate_sessions_to_shared(user.id, project_id)
    rows = [state.public_conversation(c) for c in state.conversations.values() if c["owner"] == user.id and c["project_id"] == project_id and not c.get("hidden")]
    return sorted(rows, key=lambda row: row["updated_at"], reverse=True)


@router.post("/conversations", dependencies=write)
async def create_shared_conversation(body: SharedConversationBody, user=Depends(local_owner), db=Depends(get_db)):
    project = get_project(db, user, body.project_id)
    a = adapter(body.provider, user.id)
    validate_options(a, body.model, body.mode)
    sid = await a.create(project.path, body.model, body.mode)
    session = state.register(user.id, a.provider, sid, project.id, project.path, body.model, body.mode, body.title or "New conversation")
    if a.provider == "claude":
        session["claude_started"] = False
    conversation = state.create_conversation(user.id, project.id, project.path, a.provider, sid, body.title or "New conversation")
    session["shared_conversation_id"] = conversation["id"]
    session["shared_synced_messages"] = 0
    state.save()
    return state.public_conversation(conversation)


@router.get("/conversations/{cid}")
async def read_shared_conversation(cid: str, user=Depends(local_owner)):
    conversation = shared_conversation_for(cid, user.id)
    session = state.sessions.get(conversation["session_id"])
    if not conversation["messages"] and session and not session.get("messages"):
        a = adapter(conversation["provider"], user.id)
        if a.status == "connected":
            with suppress(Exception):
                conversation["messages"] = imported_messages(await a.read(session["id"]), conversation["provider"])[-2000:]
                conversation["updated_at"] = now()
                state.save_conversations()
    return state.public_conversation(conversation)


@router.patch("/conversations/{cid}", dependencies=write)
async def edit_shared_conversation(cid: str, body: SharedEdit, user=Depends(local_owner)):
    conversation = shared_conversation_for(cid, user.id)
    session = state.sessions.get(conversation["session_id"])
    if session and session["status"] in {"running", "awaiting_approval"} and (body.archived or body.hidden):
        raise HTTPException(409, "Interrupt the active agent before archiving this conversation.")
    conversation.update(body.model_dump(exclude_none=True))
    conversation["updated_at"] = now()
    state.save_conversations()
    return state.public_conversation(conversation)


@router.post("/conversations/{cid}/switch", dependencies=write)
async def switch_shared_provider(cid: str, body: SharedSwitchBody, user=Depends(local_owner), db=Depends(get_db)):
    conversation = shared_conversation_for(cid, user.id)
    current = state.sessions.get(conversation["session_id"])
    if current and current["status"] in {"running", "awaiting_approval"}:
        raise HTTPException(409, "Wait for the current agent or interrupt it before switching.")
    if body.provider == conversation["provider"]:
        return state.public_conversation(conversation)
    if not body.confirm_context:
        raise HTTPException(422, "Confirm before sending this conversation context to another provider.")
    project = get_project(db, user, conversation["project_id"])
    a = adapter(body.provider, user.id)
    validate_options(a, body.model, body.mode)
    sid = await a.create(project.path, body.model, body.mode)
    session = state.register(user.id, body.provider, sid, project.id, project.path, body.model, body.mode, conversation["title"])
    if body.provider == "claude":
        session["claude_started"] = False
    session["shared_conversation_id"] = conversation["id"]
    session["shared_synced_messages"] = 0
    conversation["provider"] = body.provider
    conversation["session_id"] = sid
    conversation["provider_sessions"].append({"provider": body.provider, "session_id": sid, "created_at": now()})
    conversation["needs_context_transfer"] = bool(conversation["messages"])
    conversation["updated_at"] = now()
    state.save()
    state.save_conversations()
    return state.public_conversation(conversation)


@router.post("/conversations/{cid}/messages", dependencies=write)
async def send_shared_message(cid: str, body: SharedMessage, user=Depends(local_owner), db=Depends(get_db)):
    conversation = shared_conversation_for(cid, user.id)
    if conversation["archived"]:
        raise HTTPException(409, "Restore this conversation before sending a message.")
    project = get_project(db, user, conversation["project_id"])
    session = state.sessions.get(conversation["session_id"])
    if not session or session.get("owner") != user.id or session.get("shared_conversation_id") != conversation["id"]:
        raise HTTPException(409, "The active provider session is unavailable. Switch agent and try again.")
    a = adapter(conversation["provider"], user.id)
    validate_options(a, body.model, body.mode)
    if session["archived"] or session.get("hidden"):
        raise HTTPException(409, "Restore this provider session before sending a message.")
    if (user.id, conversation["provider"], session["id"]) not in loaded:
        await a.resume(session["id"], project.path, body.mode, body.model)
        loaded.add((user.id, conversation["provider"], session["id"]))
    try:
        state.acquire(session)
    except ValueError as exc:
        raise HTTPException(409, str(exc)) from exc

    context_transfer = bool(conversation.get("needs_context_transfer", False))
    provider_text = body.text
    if context_transfer:
        context_index = max(0, int(session.get("shared_context_index", 0)))
        history = conversation["messages"][max(context_index, len(conversation["messages"]) - 24):]
        transcript = "\n\n".join(
            f"[{row['role'].upper()} via {row.get('provider', 'DevPulse')}]: {row['text']}"
            for row in history if row.get("text")
        )
        transcript = transcript[-30000:]
        provider_text = "Use the following prior DevPulse conversation as context. Continue the work from the latest user request; verify repository contents and do not assume earlier claims are current.\n\n" + transcript + "\n\n[NEW USER MESSAGE]: " + body.text
    conversation["provider"] = a.provider
    conversation["updated_at"] = now()
    state.append_conversation_message(conversation, "user", body.text, a.provider)
    session.update(mode=body.mode, model=body.model)
    session["messages"].append({"role": "user", "text": redact(body.text), "timestamp": now()})
    session["shared_synced_messages"] = len(session["messages"])
    if session["title"] == "New conversation":
        session["title"] = redact(body.text)[:80]
    state.save()

    async def turn():
        try:
            await a.send_message(session, provider_text, body.model, body.mode)
            if context_transfer:
                conversation["needs_context_transfer"] = False
                state.save_conversations()
        except Exception as exc:
            a.emit(session["id"], "error", {"message": str(exc) if isinstance(exc, RuntimeErrorSafe) else "The provider could not complete this turn. Check authentication and reconnect."})
            state.release(session["id"], "error")
        finally:
            active.pop(session["id"], None)
    active[session["id"]] = asyncio.create_task(turn())
    return {"accepted": True, "context_transferred": context_transfer}


def github_repository(remote_url):
    match = re.search(r"github\.com[:/]([^/\s:]+)/([^/\s?#]+?)(?:\.git)?$", str(remote_url or "").rstrip("/"), re.IGNORECASE)
    if not match:
        return None
    owner, name = match.groups()
    return f"{owner}/{name}"


def assistant_history(conversation):
    selected = []
    length = 0
    for message in reversed(conversation.get("messages", [])[-24:]):
        text = str(message.get("text", ""))
        if not text:
            continue
        addition = len(text)
        if length + addition > 30000:
            remaining = 30000 - length
            if remaining > 0:
                selected.append({"role": message.get("role", "assistant"), "text": text[-remaining:], "provider": message.get("provider", "DevPulse")})
            break
        selected.append({"role": message.get("role", "assistant"), "text": text, "provider": message.get("provider", "DevPulse")})
        length += addition
    return [{"id": str(index), **message} for index, message in enumerate(reversed(selected))]


@router.post("/conversations/{cid}/devpulse-ai", dependencies=write)
async def ask_devpulse_ai(cid: str, body: SharedAssistantMessage, request: Request, user=Depends(local_owner), db=Depends(get_db)):
    conversation = shared_conversation_for(cid, user.id)
    if conversation.get("archived"):
        raise HTTPException(409, "Restore this conversation before sending a message.")
    session = state.sessions.get(conversation.get("session_id"))
    if session and session.get("status") in {"running", "awaiting_approval"}:
        raise HTTPException(409, "Wait for the active agent or interrupt it before asking DevPulse AI.")
    project = get_project(db, user, conversation["project_id"])
    repository = github_repository(project.remote_url)
    if body.paths and not repository:
        raise HTTPException(422, "Attach repository files only after connecting this project to GitHub.")

    thread_id = conversation.get("ai_thread_id")
    thread = db.query(AIThread).filter_by(id=thread_id, user_id=user.id).one_or_none() if thread_id else None
    if not thread:
        thread = AIThread(user_id=user.id, title=conversation.get("title") or "Shared conversation", repository=repository)
        db.add(thread)
        db.flush()
        conversation["ai_thread_id"] = thread.id
    elif repository and not thread.repository:
        thread.repository = repository
    thread.messages = assistant_history(conversation)
    db.commit()
    state.save_conversations()

    result = await assistant_chat(
        thread.id,
        AssistantChatBody(provider="managed", text=body.text, paths=body.paths, project_id=project.id),
        request,
        user,
        db,
    )
    messages = result.get("messages", [])
    user_message = next((message for message in reversed(messages) if message.get("role") == "user"), None)
    assistant_message = next((message for message in reversed(messages) if message.get("role") == "assistant"), None)
    if not user_message or not assistant_message:
        raise HTTPException(502, "DevPulse AI returned an incomplete response.")

    state.append_conversation_message(conversation, "user", body.text, "managed")
    metadata = {key: assistant_message[key] for key in ("tool", "links", "issue_draft", "proposal") if key in assistant_message}
    state.append_conversation_message(conversation, "assistant", assistant_message.get("text", ""), "managed", metadata)
    conversation["needs_context_transfer"] = True
    conversation["updated_at"] = now()
    state.save_conversations()
    return {"accepted": True, "ai_thread_id": thread.id, "message": assistant_message, "context_transferred": True}


@router.get("/{provider}/sessions")
async def sessions(provider: str, project_id: str, user=Depends(local_owner), db=Depends(get_db)):
    project = get_project(db, user, project_id)
    a = adapter(provider, user.id)
    if a.status == "connected":
        for row in await a.list_sessions(project.path):
            if row.get("cwd") and Path(row["cwd"]).resolve() == Path(project.path).resolve() and row["id"] not in state.sessions:
                state.register(user.id, provider, row["id"], project.id, project.path, title=row.get("title") or "Imported session")
    return {"items": [state.public(s) for s in state.sessions.values() if s["project_id"] == project_id and s["owner"] == user.id and s["provider"] == provider and not s.get("hidden")]}


@router.post("/{provider}/sessions", dependencies=write)
async def create(provider: str, body: SessionBody, user=Depends(local_owner), db=Depends(get_db)):
    project = get_project(db, user, body.project_id)
    a = adapter(provider, user.id)
    validate_options(a, body.model, body.mode)
    sid = await a.create(project.path, body.model, body.mode)
    loaded.add((user.id, provider, sid))
    session = state.register(user.id, provider, sid, project.id, project.path, body.model, body.mode)
    if provider == "claude":
        session["claude_started"] = False
        state.save()
    return state.public(session)


@router.get("/{provider}/sessions/{sid}")
async def read(provider: str, sid: str, user=Depends(local_owner)):
    s = session_for(provider, sid, user.id)
    a = adapter(provider, user.id)
    result = state.public(s)
    if a.status == "connected" and not s["messages"]:
        with suppress(RuntimeErrorSafe):
            result["raw_history"] = redact(await a.read(sid))
    return result


@router.post("/{provider}/sessions/{sid}/resume", dependencies=write)
async def resume(provider: str, sid: str, body: SessionBody, user=Depends(local_owner), db=Depends(get_db)):
    s = session_for(provider, sid, user.id)
    project = get_project(db, user, body.project_id)
    if project.id != s["project_id"] or Path(project.path) != Path(s["cwd"]):
        raise HTTPException(409, "Select the project associated with this thread.")
    a = adapter(provider, user.id)
    a.assert_connected()
    if (user.id, provider, sid) not in loaded:
        await a.resume(sid, project.path, s["mode"], s["model"])
        loaded.add((user.id, provider, sid))
    return state.public(s)


class Message(BaseModel):
    text: str = Field(min_length=1, max_length=50000)
    mode: str = "ask"
    model: str | None = None


@router.post("/{provider}/sessions/{sid}/messages", dependencies=write)
async def send(provider: str, sid: str, body: Message, user=Depends(local_owner), db=Depends(get_db)):
    s = session_for(provider, sid, user.id)
    get_project(db, user, s["project_id"])
    a = adapter(provider, user.id)
    validate_options(a, body.model, body.mode)
    if s["archived"] or s.get("hidden"):
        raise HTTPException(409, "Restore this conversation first.")
    if (user.id, provider, sid) not in loaded:
        await a.resume(sid, s["cwd"], body.mode, body.model)
        loaded.add((user.id, provider, sid))
    try:
        state.acquire(s)
    except ValueError as exc:
        raise HTTPException(409, str(exc)) from exc
    s.update(mode=body.mode, model=body.model)
    s["messages"].append({"role": "user", "text": redact(body.text), "timestamp": now()})
    if s["title"] == "New conversation":
        s["title"] = redact(body.text)[:80]
    state.save()
    async def turn():
        try:
            await a.send_message(s, body.text, body.model, body.mode)
        except Exception as exc:
            a.emit(sid, "error", {"message": str(exc) if isinstance(exc, RuntimeErrorSafe) else "The provider could not complete this turn. Check authentication and reconnect."})
            state.release(sid, "error")
        finally:
            active.pop(sid, None)
    active[sid] = asyncio.create_task(turn())
    return {"accepted": True}


@router.post("/{provider}/sessions/{sid}/interrupt", dependencies=write)
async def interrupt(provider: str, sid: str, user=Depends(local_owner)):
    session_for(provider, sid, user.id)
    await adapter(provider, user.id).interrupt(sid)
    return {"ok": True}


class Edit(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=160)
    pinned: bool | None = None
    archived: bool | None = None
    hidden: bool | None = None


@router.patch("/{provider}/sessions/{sid}", dependencies=write)
async def update(provider: str, sid: str, body: Edit, user=Depends(local_owner)):
    s = session_for(provider, sid, user.id)
    if s["status"] in {"running", "awaiting_approval"} and (body.hidden or body.archived):
        raise HTTPException(409, "Interrupt the turn first.")
    s.update(body.model_dump(exclude_none=True))
    state.save()
    return state.public(s)


@router.post("/{provider}/sessions/{sid}/archive", dependencies=write)
async def archive(provider: str, sid: str, user=Depends(local_owner)):
    s = session_for(provider, sid, user.id)
    if s["status"] in {"running", "awaiting_approval"}:
        raise HTTPException(409, "Interrupt the turn first.")
    a = adapter(provider, user.id)
    if a.capabilities.get("archive"):
        a.assert_connected()
        await a.archive(sid)
        loaded.discard((user.id, provider, sid))
    s["archived"] = True
    state.save()
    return {"ok": True}


async def shutdown():
    for a in list(adapters.values()):
        with suppress(Exception):
            await a.dispose()
    for task in list(active.values()):
        task.cancel()

