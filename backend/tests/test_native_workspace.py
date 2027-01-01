import asyncio
from unittest.mock import AsyncMock
from pathlib import Path
from uuid import uuid4

import pytest
from fastapi import HTTPException
from app.api import device, projects, runtime
from app.core.config import settings
from app.models.projects import LocalProject
from app.models.ai import AIThread
from app.runtime.adapters import CodexAdapter, CursorAdapter
from app.runtime.state import RuntimeState
from app.runtime.transport import RuntimeErrorSafe, child_environment
from test_ai_workspace import env


@pytest.fixture
def workstation(env, monkeypatch, tmp_path):
    client, db, user = env
    monkeypatch.setattr(settings, "local_agent_github_login", user.login)
    monkeypatch.setattr(projects, "WORKSPACE_ROOT", tmp_path / "projects")
    monkeypatch.setattr(runtime, "state", RuntimeState(tmp_path / "runtime.json"))
    monkeypatch.setattr(runtime, "adapters", {})
    row = client.post("/api/projects", json={"name":"native-check","action":"create","confirm":True})
    assert row.status_code == 200, row.text
    return client, row.json(), user


def test_local_routes_deny_remote_account(env, tmp_path, monkeypatch):
    client, _, _ = env
    monkeypatch.setattr(settings, "devpulse_data_dir", str(tmp_path))
    monkeypatch.setattr(settings, "local_agent_github_login", "")
    assert client.get("/api/projects").status_code == 403
    assert client.get("/api/runtime/providers").status_code == 403


def test_editor_git_and_conflict(workstation):
    client, project, _ = workstation
    url = "/api/projects/" + project["id"]
    assert client.get(url + "/tree").json()["items"][0]["name"] == "README.md"
    original = client.get(url + "/file", params={"path":"README.md"}).json()
    write = {"path":"README.md","expected_hash":original["hash"],"content":"# Edited\n"}
    assert client.put(url + "/file", json=write).status_code == 200
    assert client.put(url + "/file", json=write).status_code == 409
    for name in ("../outside.txt",".env.private",".git/config"):
        assert client.get(url+"/file",params={"path":name}).status_code == 403
    assert client.get(url+"/search", params={"q":"Edited"}).json()["matches"][0]["path"] == "README.md"
    args = {"action":"stage","paths":["README.md"]}
    assert client.post(url+"/git",json=args).status_code == 400
    result = client.post(url+"/git",json={**args,"confirm":True})
    assert result.json()["status"]["changes"][0]["staged"]
    assert "+# Edited" in client.get(url+"/diff",params={"path":"README.md","staged":"true"}).json()["diff"]


def test_lock_resume_and_approval_protocol(tmp_path):
    state=RuntimeState(tmp_path/"state.json")
    a=CodexAdapter("owner",state)
    b=CursorAdapter("owner",state)
    a.rpc=AsyncMock()
    b.rpc=AsyncMock()
    s=state.register("owner","codex","one","p",tmp_path,mode="ask")
    second=state.register("owner","cursor","two","p",tmp_path,mode="agent")
    state.acquire(s)
    with pytest.raises(ValueError):
        state.acquire(second)
    asyncio.run(a.on_event({"id":14,"method":"item/fileChange/requestApproval","params":{"threadId":"one"}}))
    approval=next(iter(state.approvals.values()))
    asyncio.run(a.decide(approval,"approve"))
    a.rpc.reply.assert_awaited_once_with(14,{"decision":"decline"})
    asyncio.run(a.on_event({"method":"turn/completed","params":{"threadId":"one","turn":{"status":"completed"}}}))
    state.acquire(second)
    asyncio.run(b.on_event({"method":"session/update","params":{"sessionId":"two","update":{"sessionUpdate":"agent_message_chunk","content":{"text":"hello"}}}}))
    state.save()
    restored=RuntimeState(tmp_path/"state.json")
    assert restored.sessions["two"]["messages"][-1]["text"] == "hello"
    assert restored.sessions["two"]["status"] == "interrupted"


def test_cursor_uses_project_scoped_acp_process_and_advertised_model_option(monkeypatch, tmp_path):
    state = RuntimeState(tmp_path / "cursor-runtime.json")
    adapter = CursorAdapter("owner", state)
    adapter.status = "connected"
    monkeypatch.setattr(adapter, "installed", lambda: True)
    monkeypatch.setattr("app.runtime.adapters.shutil.which", lambda _name: "agent")

    class FakeRpc:
        def __init__(self, command, on_message, cwd=None):
            self.command, self.on_message, self.cwd = command, on_message, cwd
            self.closed = False
            self.process = type("Process", (), {"returncode": None})()
            self.requests = []

        async def start(self):
            return None

        async def request(self, method, params=None, timeout=45):
            self.requests.append((method, params or {}))
            if method == "initialize":
                return {"agentInfo": {"version": "test"}, "agentCapabilities": {"loadSession": True, "sessionCapabilities": {"list": True}}}
            if method == "session/new":
                return {"sessionId": Path(self.cwd).name, "configOptions": [{"id": "model", "name": "Model", "category": "model", "type": "select", "currentValue": "model-a", "options": [{"value": "model-a", "name": "Model A"}]}], "modes": {"availableModes": [{"id": "ask"}, {"id": "agent"}]}}
            return {}

        async def notify(self, *_args, **_kwargs):
            return None

        async def reply(self, *_args, **_kwargs):
            return None

        async def send(self, *_args, **_kwargs):
            return None

        async def close(self):
            self.closed = True

    made = []
    def fake_rpc(*args, **kwargs):
        rpc = FakeRpc(*args, **kwargs)
        made.append(rpc)
        return rpc
    monkeypatch.setattr("app.runtime.adapters.JsonRpcProcess", fake_rpc)

    async def exercise():
        left, right = tmp_path / "left-project", tmp_path / "right-project"
        left.mkdir()
        right.mkdir()
        left_id = await adapter.create(left, None, "ask")
        right_id = await adapter.create(right, None, "ask")
        left_session = state.register("owner", "cursor", left_id, "left", left, mode="agent")
        right_session = state.register("owner", "cursor", right_id, "right", right, mode="agent")
        await adapter.send_message(left_session, "update left", model="model-a", mode="agent")
        await adapter.send_message(right_session, "update right", model="model-a", mode="agent")
        await adapter.dispose()
        return left, right

    left, right = asyncio.run(exercise())
    assert [rpc.cwd for rpc in made] == [str(left.resolve()), str(right.resolve())]
    for rpc in made:
        assert ("session/set_config_option", {"sessionId": Path(rpc.cwd).name, "configId": "model", "value": "model-a"}) in rpc.requests
        assert all(method != "session/set_model" for method, _ in rpc.requests)
        assert rpc.closed


def test_cursor_finds_standard_windows_user_install_when_process_path_is_stale(tmp_path):
    install = tmp_path / "cursor-agent"
    install.mkdir()
    cli = install / "agent.cmd"
    cli.write_text("@echo off\n", encoding="utf-8")

    assert CursorAdapter._profile_executable(tmp_path) == str(cli)


def test_cursor_wraps_windows_command_shim_safely():
    cli = r"C:\Users\Developer Name\AppData\Local\cursor-agent\agent.cmd"

    command = CursorAdapter._command(cli, "acp", windows=True)

    assert command == '"' + cli + '" acp'


def test_cursor_rejects_windows_command_shims_with_shell_metacharacters():
    with pytest.raises(RuntimeErrorSafe):
        CursorAdapter._command(r"C:\Users\Dev&Test\cursor-agent\agent.cmd", "acp", windows=True)


def test_shared_conversation_requires_and_transfers_context_on_agent_switch(workstation, env, monkeypatch):
    client, project, user = workstation
    _, db, _ = env
    runtime.state.conversations = {}
    runtime.state.sessions = {}
    runtime.state.save()
    runtime.state.save_conversations()
    monkeypatch.setattr(runtime, "loaded", set())
    monkeypatch.setattr(runtime, "active", {})
    transferred = []

    class FakeAgent:
        def __init__(self, provider):
            self.provider = provider
            self.status = "connected"
            self.models = []
            self.capabilities = {"modes": ["ask", "plan", "agent"]}

        def assert_connected(self):
            assert self.status == "connected"

        async def create(self, cwd, model, mode):
            return str(uuid4())

        async def resume(self, _sid, _cwd, _mode, _model):
            return {}

        async def send_message(self, session, text, _model, _mode):
            transferred.append((self.provider, text, session["cwd"]))
            session["messages"].append({"role": "assistant", "text": "continued"})
            runtime.state.emit(user.id, self.provider, session["id"], "turn_completed", {})

    agents = {name: FakeAgent(name) for name in ("codex", "claude")}
    monkeypatch.setattr(runtime, "adapter", lambda provider, _owner: agents[provider])
    created = client.post("/api/runtime/conversations", json={"project_id": project["id"], "provider": "codex", "mode": "ask"})
    assert created.status_code == 200, created.text
    conversation = runtime.state.conversations[created.json()["id"]]
    runtime.state.append_conversation_message(conversation, "user", "Please inspect the login flow", "codex")
    runtime.state.append_conversation_message(conversation, "assistant", "The auth callback is in auth.py", "codex")

    refused = client.post(f"/api/runtime/conversations/{conversation['id']}/switch", json={"provider": "claude", "mode": "ask", "confirm_context": False})
    assert refused.status_code == 422
    assert conversation["provider"] == "codex"

    switched = client.post(f"/api/runtime/conversations/{conversation['id']}/switch", json={"provider": "claude", "mode": "ask", "confirm_context": True})
    assert switched.status_code == 200, switched.text
    assert switched.json()["needs_context_transfer"] is True

    async def send_and_wait():
        response = await runtime.send_shared_message(conversation["id"], runtime.SharedMessage(text="Continue fixing it"), user, db)
        await runtime.active[conversation["session_id"]]
        return response

    response = asyncio.run(send_and_wait())
    assert response["context_transferred"] is True
    assert transferred[0][0] == "claude"
    assert "Please inspect the login flow" in transferred[0][1]
    assert "The auth callback is in auth.py" in transferred[0][1]
    assert "Continue fixing it" in transferred[0][1]
    assert Path(transferred[0][2]).resolve() == Path(project["path"]).resolve()
    assert conversation["needs_context_transfer"] is False

def test_shared_context_handoff_is_retained_when_the_first_agent_turn_fails(workstation, env, monkeypatch):
    client, project, user = workstation
    _, db, _ = env
    runtime.state.conversations = {}
    runtime.state.sessions = {}
    runtime.state.save()
    runtime.state.save_conversations()
    monkeypatch.setattr(runtime, "loaded", set())
    monkeypatch.setattr(runtime, "active", {})

    class FakeAgent:
        def __init__(self, provider):
            self.provider = provider
            self.status = "connected"
            self.models = []
            self.capabilities = {"modes": ["ask", "plan", "agent"]}

        def assert_connected(self):
            return None

        def emit(self, sid, kind, data):
            runtime.state.emit(user.id, self.provider, sid, kind, data)

        async def create(self, _cwd, _model, _mode):
            return str(uuid4())

        async def resume(self, *_args):
            return {}

        async def send_message(self, *_args):
            raise RuntimeError("provider unavailable")

    agents = {name: FakeAgent(name) for name in ("codex", "claude")}
    monkeypatch.setattr(runtime, "adapter", lambda provider, _owner: agents[provider])
    created = client.post("/api/runtime/conversations", json={"project_id": project["id"], "provider": "codex", "mode": "ask"})
    assert created.status_code == 200, created.text
    conversation = runtime.state.conversations[created.json()["id"]]
    runtime.state.append_conversation_message(conversation, "user", "Keep this context", "codex")
    switched = client.post(f"/api/runtime/conversations/{conversation['id']}/switch", json={"provider": "claude", "mode": "ask", "confirm_context": True})
    assert switched.status_code == 200, switched.text

    async def send_and_wait():
        response = await runtime.send_shared_message(conversation["id"], runtime.SharedMessage(text="Continue"), user, db)
        await runtime.active[conversation["session_id"]]
        return response

    response = asyncio.run(send_and_wait())
    assert response["context_transferred"] is True
    assert conversation["needs_context_transfer"] is True


def test_shared_chat_can_consult_managed_ai_and_transfer_its_reply(workstation, env, monkeypatch):
    client, project, user = workstation
    _, db, _ = env
    runtime.state.conversations = {}
    runtime.state.sessions = {}
    runtime.state.save()
    runtime.state.save_conversations()
    monkeypatch.setattr(runtime, "loaded", set())
    monkeypatch.setattr(runtime, "active", {})

    class FakeAgent:
        provider = "codex"
        name = "OpenAI Codex"
        status = "connected"
        models = []
        capabilities = {"modes": ["ask", "plan", "agent"]}

        def assert_connected(self):
            return None

        async def create(self, _cwd, _model, _mode):
            return str(uuid4())

        async def resume(self, *_args):
            return {}

        async def send_message(self, session, text, _model, _mode):
            captured["native_text"] = text
            session["messages"].append({"role": "assistant", "text": "Native agent continued."})
            runtime.state.emit(user.id, self.provider, session["id"], "turn_completed", {})

    agent = FakeAgent()
    monkeypatch.setattr(runtime, "adapter", lambda _provider, _owner: agent)
    project_row = db.query(LocalProject).filter_by(id=project["id"]).one()
    project_row.remote_url = "git@github.com:cayn-dev/DevPulse.git"
    db.commit()
    created = client.post("/api/runtime/conversations", json={"project_id": project["id"], "provider": "codex", "mode": "ask"})
    assert created.status_code == 200, created.text
    conversation = runtime.state.conversations[created.json()["id"]]
    runtime.state.append_conversation_message(conversation, "user", "Inspect the current setup", "codex")
    runtime.state.append_conversation_message(conversation, "assistant", "The setup uses a local project.", "codex")
    captured = {}
    runtime.state.sessions[conversation["session_id"]]["shared_context_index"] = len(conversation["messages"])

    async def fake_assistant_chat(thread_id, body, _request, current_user, database):
        row = database.query(AIThread).filter_by(id=thread_id, user_id=current_user.id).one()
        captured["repository"] = row.repository
        captured["history"] = list(row.messages)
        captured["text"] = body.text
        captured["paths"] = body.paths
        reply = {"id": "assistant-message", "role": "assistant", "provider": "managed", "text": "I found one improvement.",
                 "proposal": {"files": [{"path": "README.md", "content": "# DevPulse", "diff": "--- old\n+++ new\n"}], "base_sha": "abc", "base_branch": "main"}}
        row.messages = [*row.messages, {"id": "user-message", "role": "user", "text": body.text, "provider": body.provider}, reply]
        database.commit()
        return {"messages": row.messages}

    monkeypatch.setattr(runtime, "assistant_chat", fake_assistant_chat)
    response = client.post(
        f"/api/runtime/conversations/{conversation['id']}/devpulse-ai",
        json={"text": "Suggest a README improvement", "paths": ["README.md"]},
    )
    assert response.status_code == 200, response.text
    assert captured["repository"] == "cayn-dev/DevPulse"
    assert captured["history"][-1]["text"] == "The setup uses a local project."
    assert captured["text"] == "Suggest a README improvement"
    assert captured["paths"] == ["README.md"]
    assert response.json()["ai_thread_id"] == conversation["ai_thread_id"]
    assert response.json()["message"]["proposal"]["files"][0]["path"] == "README.md"
    assert conversation["messages"][-2]["role"] == "user"
    assert conversation["messages"][-1]["provider"] == "managed"
    assert conversation["messages"][-1]["proposal"]["files"][0]["path"] == "README.md"
    assert conversation["needs_context_transfer"] is True

    async def send_back_to_agent():
        result = await runtime.send_shared_message(
            conversation["id"], runtime.SharedMessage(text="Now continue from the AI suggestion"), user, db
        )
        await runtime.active[conversation["session_id"]]
        return result

    native_result = asyncio.run(send_back_to_agent())
    assert native_result["context_transferred"] is True
    assert "I found one improvement." in captured["native_text"]
    assert "Suggest a README improvement" in captured["native_text"]
    assert "Inspect the current setup" not in captured["native_text"]
    assert conversation["needs_context_transfer"] is False


def test_runtime_events_owner_isolation(workstation, tmp_path):
    client, project, user = workstation
    runtime.state.register("someone_else","codex","sid",project["id"],tmp_path)
    assert client.get("/api/runtime/codex/sessions/sid").status_code == 404
    assert client.patch("/api/runtime/codex/sessions/sid",json={"pinned":True}).status_code == 404
    assert client.get("/api/runtime/activity").json() == []


def test_device_code_stays_in_backend(env,monkeypatch):
    client,_,_=env
    monkeypatch.setattr(device,"pending",{})
    mock=AsyncMock(side_effect=[{"device_code":"private-device-code","user_code":"TEST-CODE","interval":5},{"error":"slow_down"}])
    monkeypatch.setattr(device,"github",mock)
    start=client.post("/auth/github/device",json={"client_id":"testapp"})
    assert start.status_code == 200 and "private-device-code" not in start.text
    assert "httponly" in start.headers["set-cookie"].lower()
    assert client.post("/auth/github/device/check").json()["pending"]
    next(iter(device.pending.values()))["next"]=0
    assert client.post("/auth/github/device/check").json()["interval"] == 10
    client.cookies.clear()
    assert client.post("/auth/github/device/check").status_code == 410


def test_child_cannot_inherit_backend_keys(monkeypatch):
    for key in ("TOKEN_ENCRYPTION_KEY","DESKTOP_SESSION_NONCE","GITHUB_CLIENT_SECRET","OPENAI_API_KEY"):
        monkeypatch.setenv(key,"hidden")
        assert key not in child_environment()

