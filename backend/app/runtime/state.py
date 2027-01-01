import asyncio
import json
import os
from pathlib import Path
import re
from datetime import datetime, timezone
from collections import deque
from uuid import uuid4


def now():
    return datetime.now(timezone.utc).isoformat()


def redact(value):
    if isinstance(value, dict):
        return {k: ("[redacted]" if any(word in k.lower().replace("_", "") for word in ("apikey", "accesstoken", "refreshtoken", "idtoken", "secret", "authorization", "cookie")) else redact(v)) for k, v in value.items()}
    if isinstance(value, list):
        return [redact(v) for v in value]
    if isinstance(value, str):
        return re.sub(r"(?:sk-(?:ant-)?[A-Za-z0-9_-]{16,}|github_pat_[A-Za-z0-9_]{15,}|gh[pousr]_[A-Za-z0-9_]{20,}|Bearer\s+[A-Za-z0-9_.-]{20,})", "[redacted]", value)[:200000]
    return value


class RuntimeState:
    def __init__(self, path=None):
        self.path = Path(path) if path else Path(os.environ.get("DEVPULSE_DATA_DIR", Path(__file__).resolve().parents[2] / "data")) / "runtime-sessions.json"
        self.sessions = {}
        self.conversations_path = self.path.with_name("runtime-conversations.json")
        self.conversations = {}
        self.events = deque(maxlen=2000)
        self.sequence = 0
        self.changed = asyncio.Event()
        self.approvals = {}
        self.locks = {}
        if self.path.exists():
            try:
                self.sessions = json.loads(self.path.read_text(encoding="utf-8"))
                for session in self.sessions.values():
                    if session.get("status") in {"running", "awaiting_approval"}:
                        session["status"] = "interrupted"
            except (ValueError, OSError):
                self.sessions = {}
        if self.conversations_path.exists():
            try:
                self.conversations = json.loads(self.conversations_path.read_text(encoding="utf-8"))
            except (ValueError, OSError):
                self.conversations = {}

    def save(self):
        self.path.parent.mkdir(parents=True, exist_ok=True)
        temporary = self.path.with_suffix(".tmp")
        temporary.write_text(json.dumps(redact(self.sessions), ensure_ascii=False), encoding="utf-8")
        temporary.replace(self.path)

    def save_conversations(self):
        self.conversations_path.parent.mkdir(parents=True, exist_ok=True)
        temporary = self.conversations_path.with_suffix(".tmp")
        temporary.write_text(json.dumps(redact(self.conversations), ensure_ascii=False), encoding="utf-8")
        temporary.replace(self.conversations_path)

    def create_conversation(self, owner, project_id, cwd, provider, session_id, title="New conversation"):
        conversation_id = str(uuid4())
        conversation = {
            "id": conversation_id,
            "owner": owner,
            "project_id": project_id,
            "cwd": str(Path(cwd).resolve()),
            "title": title,
            "provider": provider,
            "session_id": session_id,
            "provider_sessions": [{"provider": provider, "session_id": session_id, "created_at": now()}],
            "messages": [],
            "needs_context_transfer": False,
            "created_at": now(),
            "updated_at": now(),
            "pinned": False,
            "archived": False,
        }
        self.conversations[conversation_id] = conversation
        self.save_conversations()
        return conversation

    def append_conversation_message(self, conversation, role, text, provider, metadata=None):
        message = {"role": role, "text": redact(text), "provider": provider, "timestamp": now()}
        if metadata:
            message.update(redact(metadata))
        conversation["messages"].append(message)
        conversation["messages"] = conversation["messages"][-2000:]
        conversation["updated_at"] = now()
        if role == "user" and conversation["title"] == "New conversation":
            conversation["title"] = redact(text)[:80]
        self.save_conversations()

    def sync_conversation_messages(self, session):
        conversation_id = session.get("shared_conversation_id")
        conversation = self.conversations.get(conversation_id)
        if not conversation:
            return
        start = int(session.get("shared_synced_messages", 0))
        messages = session.get("messages", [])
        for message in messages[start:]:
            if message.get("role") == "assistant" and message.get("text"):
                self.append_conversation_message(conversation, "assistant", message["text"], session["provider"])
        session["shared_synced_messages"] = len(messages)
        session["shared_context_index"] = len(conversation["messages"])
        self.save()

    def public_conversation(self, conversation):
        return {k: v for k, v in conversation.items() if k != "owner"}

    def emit(self, owner, provider, session_id, kind, data):
        self.sequence += 1
        event = {"seq": self.sequence, "owner": owner, "provider": provider, "session_id": session_id, "type": kind, "data": redact(data), "timestamp": now()}
        self.events.append(event)
        self.changed.set()
        session = self.sessions.get(session_id)
        if session:
            session["updated_at"] = now()
            session["events"] = [*session.get("events", []), {k: v for k, v in event.items() if k != "owner"}][-300:]
            if kind in {"turn_completed", "error"}:
                self.sync_conversation_messages(session)
        return event

    def register(self, owner, provider, session_id, project_id, cwd, model=None, mode="ask", title="New conversation"):
        session = self.sessions.get(session_id)
        if session and session["owner"] != owner:
            raise ValueError("Session belongs to another account.")
        session = session or {"id": session_id, "owner": owner, "provider": provider, "title": title, "messages": [], "events": [], "created_at": now(), "pinned": False, "archived": False}
        session.update({"project_id": project_id, "cwd": str(Path(cwd).resolve()), "model": model, "mode": mode, "status": "idle", "updated_at": now()})
        self.sessions[session_id] = session
        self.save()
        return session

    def acquire(self, session):
        # Serialize all native agent execution on a registered directory, including Ask.
        key = os.path.normcase(str(Path(session["cwd"]).resolve()))
        if key in self.locks:
            raise ValueError("Another agent is active in this project. Interrupt it or use an isolated Git worktree.")
        self.locks[key] = session["id"]
        session["status"] = "running"
        self.save()

    def release(self, session_id, status="idle"):
        self.locks = {k: v for k, v in self.locks.items() if v != session_id}
        session = self.sessions.get(session_id)
        if session:
            session["status"] = status
            self.save()

    def public(self, session):
        return {k: v for k, v in session.items() if k != "owner"}
