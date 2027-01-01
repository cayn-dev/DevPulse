import asyncio
import json

import pytest

from app.runtime.claude import ClaudeAdapter
from app.runtime.state import RuntimeState
from app.runtime.transport import RuntimeErrorSafe


def test_claude_cli_uses_its_profile_without_inherited_provider_secrets(monkeypatch, tmp_path):
    adapter = ClaudeAdapter("owner", RuntimeState(tmp_path / "runtime.json"))
    monkeypatch.setenv("ANTHROPIC_AUTH_TOKEN", "user-auth-secret")
    monkeypatch.setenv("ANTHROPIC_API_KEY", "other-anthropic-secret")
    monkeypatch.setenv("ANTHROPIC_BASE_URL", "https://openrouter.ai/api")
    monkeypatch.setenv("ANTHROPIC_DEFAULT_SONNET_MODEL", "provider/model")
    monkeypatch.setenv("OPENROUTER_API_KEY", "router-secret")
    monkeypatch.setenv("OPENAI_API_KEY", "unrelated-openai-secret")
    monkeypatch.setenv("GITHUB_CLIENT_SECRET", "unrelated-github-secret")

    env = adapter.cli_environment()

    assert "ANTHROPIC_AUTH_TOKEN" not in env
    assert "ANTHROPIC_API_KEY" not in env
    assert "ANTHROPIC_BASE_URL" not in env
    assert "ANTHROPIC_DEFAULT_SONNET_MODEL" not in env
    assert "OPENROUTER_API_KEY" not in env
    assert "OPENAI_API_KEY" not in env
    assert "GITHUB_CLIENT_SECRET" not in env
    assert "ANTHROPIC_AUTH_TOKEN" not in adapter.cli_environment(include_user_auth=False)


def test_claude_connection_uses_official_cli_auth(monkeypatch, tmp_path):
    adapter = ClaudeAdapter("owner", RuntimeState(tmp_path / "runtime.json"))
    monkeypatch.setattr(adapter, "installed", lambda: True)
    capture = iter(("2.1.330\n", json.dumps({"loggedIn": True, "authMethod": "claude.ai"})))

    async def fake_capture(*_args, **_kwargs):
        return next(capture)

    monkeypatch.setattr(adapter, "_capture", fake_capture)
    result = asyncio.run(adapter.connect())
    assert result["status"] == "connected"
    assert result["name"] == "Claude Code"
    assert result["account"] == {"authentication": "claude.ai"}
    assert result["capabilities"]["approvals"] is False
    assert "token" not in json.dumps(result).lower()


def test_claude_setup_does_not_require_api_key(monkeypatch, tmp_path):
    adapter = ClaudeAdapter("owner", RuntimeState(tmp_path / "runtime.json"))
    monkeypatch.setattr(adapter, "installed", lambda: True)
    monkeypatch.setattr(adapter, "executable", lambda: "claude")
    capture = iter(("2.1.330\n", json.dumps({"loggedIn": False, "authMethod": "none"})))

    async def fake_capture(*_args, **_kwargs):
        return next(capture)

    monkeypatch.setattr(adapter, "_capture", fake_capture)
    class FakeLogin:
        def __init__(self, *_args, **_kwargs):
            pass
        def poll(self):
            return 0
    monkeypatch.setattr("app.runtime.claude.subprocess.Popen", FakeLogin)
    result = asyncio.run(adapter.connect())
    assert result["status"] == "setup_required"
    assert result["account"] is None
    login_result = asyncio.run(adapter.login())
    assert login_result["command"] == "claude auth login"
    assert "token" in login_result["message"].lower()


class FakeInput:
    def __init__(self):
        self.data = bytearray()
        self.closed = False

    def write(self, value):
        self.data.extend(value)

    async def drain(self):
        return None

    def close(self):
        self.closed = True


class FakeReader:
    def __init__(self, rows):
        self.rows = iter(row.encode() + b"\n" for row in rows)

    async def readline(self):
        return next(self.rows, b"")

    async def read(self, _limit):
        return b""


class FakeProcess:
    def __init__(self, rows):
        self.stdin = FakeInput()
        self.stdout = FakeReader(rows)
        self.stderr = FakeReader([])
        self.returncode = None
        self.pid = 42

    async def wait(self):
        self.returncode = 0
        return 0

    def terminate(self):
        self.returncode = -15

    def kill(self):
        self.returncode = -9


def test_claude_streams_inside_a_resumed_devpulse_session(monkeypatch, tmp_path):
    state = RuntimeState(tmp_path / "runtime.json")
    adapter = ClaudeAdapter("owner", state)
    adapter.status = "connected"
    monkeypatch.setattr(adapter, "executable", lambda: "claude")
    sid = "4db9401c-520f-44aa-a121-9fe5aff11803"
    session = state.register("owner", "claude", sid, "project", tmp_path, mode="agent")
    session["claude_started"] = True
    session["messages"].append({"role": "user", "text": "Earlier context"})
    state.acquire(session)
    proc = FakeProcess([
        json.dumps({"type": "stream_event", "event": {"delta": {"type": "text_delta", "text": "Done."}}}),
        json.dumps({"type": "assistant", "message": {"content": [{"type": "tool_use", "name": "Read", "input": {"file_path": "README.md"}}]}}),
        json.dumps({"type": "result", "result": "Done."}),
    ])
    calls = {}

    async def fake_spawn(*args, **kwargs):
        calls["args"] = args
        calls["kwargs"] = kwargs
        return proc

    monkeypatch.setattr(asyncio, "create_subprocess_exec", fake_spawn)
    asyncio.run(adapter.send_message(session, "secret prompt text", mode="agent"))

    assert "--resume" in calls["args"]
    assert sid in calls["args"]
    assert "--permission-mode" in calls["args"] and "acceptEdits" in calls["args"]
    assert "--restricted" in calls["args"]
    assert "--safe-mode" not in calls["args"]
    assert "--bare" not in calls["args"]
    assert "--permission-prompts" in calls["args"] and "none" in calls["args"]
    assert "--tools" in calls["args"]
    assert "Read,Glob,Grep,LS,Write,Edit,NotebookEdit" in calls["args"]
    assert "Bash" not in calls["args"]
    assert "secret prompt text" not in calls["args"]
    assert "Use the user request provided on standard input as the task." in calls["args"]
    assert proc.stdin.data.decode() == "secret prompt text\n"
    assert session["messages"][-1] == {"role": "assistant", "text": "Done.", "timestamp": session["messages"][-1]["timestamp"]}
    assert session["status"] == "idle"
    assert [event["type"] for event in state.events] == ["message_delta", "tool", "message", "turn_completed"]


def test_claude_first_prompt_creates_native_session_even_after_devpulse_records_user_text(monkeypatch, tmp_path):
    state = RuntimeState(tmp_path / "runtime.json")
    adapter = ClaudeAdapter("owner", state)
    adapter.status = "connected"
    monkeypatch.setattr(adapter, "executable", lambda: "claude")
    sid = "4db9401c-520f-44aa-a121-9fe5aff11803"
    session = state.register("owner", "claude", sid, "project", tmp_path, mode="ask")
    # The shared conversation API records the user message before starting the CLI.
    session["messages"].append({"role": "user", "text": "First request"})
    state.acquire(session)
    proc = FakeProcess([json.dumps({"type": "result", "result": "Ready."})])
    calls = {}

    async def fake_spawn(*args, **kwargs):
        calls["args"] = args
        return proc

    monkeypatch.setattr(asyncio, "create_subprocess_exec", fake_spawn)
    asyncio.run(adapter.send_message(session, "First request", mode="ask"))

    assert "--session-id" in calls["args"]
    assert "--resume" not in calls["args"]
    assert "--input-format" not in calls["args"]
    assert "--permission-mode" in calls["args"] and "manual" in calls["args"]
    assert "--restricted" in calls["args"]
    assert "Read,Glob,Grep,LS" in calls["args"]
    assert "Bash" not in calls["args"]
    assert session["claude_started"] is True


def test_claude_resume_is_limited_to_owner_and_project(tmp_path):
    state = RuntimeState(tmp_path / "runtime.json")
    adapter = ClaudeAdapter("owner", state)
    adapter.status = "connected"
    session = state.register("owner", "claude", "session", "project", tmp_path)
    with pytest.raises(RuntimeErrorSafe):
        asyncio.run(adapter.resume("session", tmp_path / "other-project"))
    with pytest.raises(RuntimeErrorSafe):
        asyncio.run(ClaudeAdapter("other", state).resume("session", tmp_path))
