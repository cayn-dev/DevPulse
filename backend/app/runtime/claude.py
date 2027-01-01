"""Claude Code CLI adapter.

DevPulse delegates authentication and model requests to the official, unmodified
Claude Code CLI installed by the user. Credentials stored in the user's Claude
profile remain there. Shell-level Anthropic/OpenRouter overrides are removed so
they cannot silently redirect or conflict with the account selected for DevPulse.
"""

import asyncio
import json
import os
import shutil
import signal
import subprocess
from contextlib import suppress
from pathlib import Path
from uuid import UUID, uuid4

from app.runtime.adapters import Adapter
from app.runtime.state import now, redact
from app.runtime.transport import RuntimeErrorSafe, child_environment


class ClaudeAdapter(Adapter):
    provider, name = "claude", "Claude Code"

    def __init__(self, owner, state):
        super().__init__(owner, state)
        self.capabilities.update(history_import=False, models=False, account=True, usage=False, archive=False, login=True, approvals=False)
        self.processes = {}
        self.login_process = None
        self.capabilities["modes"] = ["ask", "plan", "agent"]

    def executable(self):
        return shutil.which("claude")

    def installed(self):
        return bool(self.executable())

    @staticmethod
    def cli_environment(include_user_auth=True):
        env = child_environment()
        # Native agent sign-in is managed by the official CLI profile. Do not
        # inherit machine-wide provider routing or API credentials: a stale
        # ANTHROPIC_BASE_URL / ANTHROPIC_AUTH_TOKEN pair can override a valid
        # Claude account session (for example after using OpenRouter), and
        # forwarding those credentials would surprise the user or incur API
        # charges. The DevPulse chat currently supports account-backed local CLI
        # sign-in; API gateway credentials are configured separately in DevPulse AI.
        for name in tuple(env):
            if name.upper().startswith("ANTHROPIC_") or name.upper().startswith("OPENROUTER_"):
                env.pop(name, None)
        return env

    @staticmethod
    def _command(executable, *args):
        """Launch native executables directly; support the npm Windows shim safely.

        Dynamic prompts are sent over stdin, never interpolated into a shell
        command. The only command text for cmd.exe is the fixed CLI argument list.
        """
        if os.name == "nt" and Path(executable).suffix.lower() in {".cmd", ".bat"}:
            if any(char in str(executable) for char in '&|<>^()%!\n\r'):
                raise RuntimeErrorSafe("The Claude CLI path contains unsupported command characters. Reinstall the official CLI in a standard Windows path.")
            command = subprocess.list2cmdline([str(executable), *map(str, args)])
            return [os.environ.get("COMSPEC", "cmd.exe"), "/d", "/s", "/c", '"' + command + '"']
        return [str(executable), *map(str, args)]

    async def _capture(self, *args, timeout=15, env=None):
        executable = self.executable()
        if not executable:
            raise RuntimeErrorSafe("Install the official Claude Code CLI, then restart DevPulse.")
        proc = None
        try:
            proc = await asyncio.create_subprocess_exec(
                *self._command(executable, *args),
                stdin=asyncio.subprocess.DEVNULL,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.PIPE,
                env=env or child_environment(),
                creationflags=0x08000000 if os.name == "nt" else 0,
            )
            stdout, _stderr = await asyncio.wait_for(proc.communicate(), timeout=timeout)
        except asyncio.TimeoutError as exc:
            if proc and proc.returncode is None:
                proc.kill()
                await proc.wait()
            raise RuntimeErrorSafe("Claude Code did not respond. Check the CLI installation and retry.") from exc
        except (OSError, NotImplementedError) as exc:
            raise RuntimeErrorSafe("Claude Code could not start. Check its installation and operating-system permissions.") from exc
        if proc.returncode:
            raise RuntimeErrorSafe("Claude Code could not verify the account. Run `claude auth login` and try again.")
        return stdout.decode("utf-8", errors="replace")[:1_000_000]

    async def connect(self):
        if not self.installed():
            raise RuntimeErrorSafe("Install the official Claude Code CLI, then restart DevPulse.")
        cli_env = self.cli_environment()
        version = await self._capture("--version", timeout=10, env=cli_env)
        self.version = version.strip().splitlines()[0][:120] if version.strip() else None
        try:
            raw = await self._capture("auth", "status", "--json", timeout=15, env=cli_env)
            status = json.loads(raw)
        except (RuntimeErrorSafe, ValueError):
            status = {}
        logged_in = bool(status.get("loggedIn", status.get("logged_in", False)))
        auth_method = status.get("authMethod") or status.get("auth_method") or ""
        if logged_in or auth_method in {"claude.ai", "oauth_token", "api_key", "api_key_helper", "third_party"}:
            self.status = "connected"
            self.account = {"authentication": auth_method or "Claude Code account"}
            self.error = None
        else:
            self.status = "setup_required"
            self.account = None
            self.error = None
        return self.info()

    async def login(self):
        executable = self.executable()
        if not executable:
            raise RuntimeErrorSafe("Install the official Claude Code CLI, then restart DevPulse.")
        if os.name == "nt" and (self.login_process is None or self.login_process.poll() is not None):
            try:
                self.login_process = subprocess.Popen(
                    self._command(executable, "auth", "login"),
                    cwd=str(Path.home()),
                    env=self.cli_environment(include_user_auth=False),
                    creationflags=subprocess.CREATE_NEW_CONSOLE,
                    close_fds=True,
                )
                return {"command": "claude auth login", "message": "The official Claude Code sign-in window is open. Complete sign-in there, then return to DevPulse and verify the connection. DevPulse never reads the sign-in token."}
            except (OSError, ValueError) as exc:
                raise RuntimeErrorSafe("The official Claude Code sign-in window could not open. Run `claude auth login` in PowerShell instead.") from exc
        return {
            "command": "claude auth login",
            "message": "Run `claude auth login` in PowerShell as the same Windows user, finish Anthropic’s official sign-in, then return here and verify the connection. DevPulse never reads the sign-in token.",
        }

    async def list_sessions(self, cwd=None):
        self.assert_connected()
        root = str(Path(cwd).resolve()) if cwd else None
        return [
            {"id": row["id"], "title": row.get("title", "Claude Code conversation"), "cwd": row.get("cwd"), "provider": self.provider, "updated_at": row.get("updated_at"), "imported": False}
            for row in self.state.sessions.values()
            if row.get("owner") == self.owner and row.get("provider") == self.provider and (not root or os.path.normcase(str(Path(row.get("cwd", "")).resolve())) == os.path.normcase(root))
        ]

    async def create(self, cwd, model, mode):
        self.assert_connected()
        return str(uuid4())

    async def resume(self, sid, cwd, mode="ask", model=None):
        self.assert_connected()
        session = self.state.sessions.get(sid)
        if not session or session.get("owner") != self.owner:
            raise RuntimeErrorSafe("Claude Code session is not available in this DevPulse workspace.")
        if os.path.normcase(str(Path(session["cwd"]).resolve())) != os.path.normcase(str(Path(cwd).resolve())):
            raise RuntimeErrorSafe("The selected project does not match this Claude Code session.")
        return {"session_id": sid}

    async def read(self, sid):
        session = self.state.sessions.get(sid)
        if not session or session.get("owner") != self.owner:
            raise RuntimeErrorSafe("Claude Code session is not available in this DevPulse workspace.")
        return {"messages": [{"type": row.get("role"), "content": row.get("text", "")} for row in session.get("messages", [])]}

    async def send_message(self, session, text, model=None, mode="ask"):
        executable = self.executable()
        if not executable:
            raise RuntimeErrorSafe("Install the official Claude Code CLI, then restart DevPulse.")
        try:
            UUID(session["id"])
        except (KeyError, ValueError, TypeError) as exc:
            raise RuntimeErrorSafe("Claude Code session ID is invalid. Start a new shared conversation.") from exc

        # Claude Code's CLI calls the interactive ask-before-action mode
        # `manual`; `default` is not a valid --permission-mode value.
        permission_mode = {"ask": "manual", "plan": "plan", "agent": "acceptEdits"}.get(mode)
        if not permission_mode:
            raise RuntimeErrorSafe("Choose ask, plan or agent mode before sending a message.")
        # Use the official CLI in non-interactive print mode. `--restricted`
        # keeps built-in file tools inside the selected project, ignores
        # user/project/local customizations and removes code-execution tools.
        # Do not let permission requests wait on an interactive host DevPulse
        # cannot answer through this CLI interface. Keep the tool surface
        # explicit: Claude can inspect project files in every mode and edit
        # files in Agent mode, while shell commands run through DevPulse's
        # separate terminal.
        tools = "Read,Glob,Grep,LS"
        if mode == "agent":
            tools += ",Write,Edit,NotebookEdit"
        args = [
            "-p", "--restricted",
            "--output-format", "stream-json",
            "--verbose", "--include-partial-messages",
            "--permission-mode", permission_mode,
            "--permission-prompts", "none",
            "--tools", tools,
        ]
        if session.get("claude_started"):
            args.extend(["--resume", session["id"]])
        else:
            args.extend(["--session-id", session["id"]])
        if model:
            args.extend(["--model", model])
        args.append("Use the user request provided on standard input as the task.")

        try:
            proc = await asyncio.create_subprocess_exec(
                *self._command(executable, *args),
                cwd=session["cwd"],
                env=self.cli_environment(),
                stdin=asyncio.subprocess.PIPE,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.PIPE,
                limit=4 * 1024 * 1024,
                creationflags=(0x08000000 | 0x00000200) if os.name == "nt" else 0,
            )
        except (OSError, NotImplementedError) as exc:
            raise RuntimeErrorSafe("Claude Code could not start. Check the CLI installation and project permissions.") from exc

        self.processes[session["id"]] = proc
        stderr_tail = bytearray()
        async def drain_stderr():
            while chunk := await proc.stderr.read(16 * 1024):
                stderr_tail.extend(chunk)
                if len(stderr_tail) > 64 * 1024:
                    del stderr_tail[:-64 * 1024]
        stderr_task = asyncio.create_task(drain_stderr())
        assistant_parts = []
        try:
            # The official CLI documents plain text on stdin for print mode.
            # Keep prompts out of argv and avoid relying on its undocumented
            # stream-json input protocol.
            proc.stdin.write((text + "\n").encode("utf-8"))
            await proc.stdin.drain()
            proc.stdin.close()
            while line := await proc.stdout.readline():
                try:
                    event = json.loads(line)
                except (ValueError, UnicodeDecodeError):
                    continue
                if not isinstance(event, dict):
                    continue
                if event.get("type") == "stream_event":
                    delta = event.get("event", {}).get("delta", {})
                    if delta.get("type") == "text_delta" and isinstance(delta.get("text"), str):
                        value = delta["text"]
                        assistant_parts.append(value)
                        self.emit(session["id"], "message_delta", {"text": value})
                elif event.get("type") == "assistant":
                    blocks = event.get("message", {}).get("content", [])
                    for block in blocks if isinstance(blocks, list) else []:
                        if isinstance(block, dict) and block.get("type") == "tool_use":
                            self.emit(session["id"], "tool", {"name": block.get("name"), "input": block.get("input", {})})
                elif event.get("type") == "result":
                    if event.get("is_error"):
                        raise RuntimeErrorSafe("Claude Code reported a failed turn. Check the account, model access and CLI activity.")
                    result = event.get("result")
                    if isinstance(result, str) and result:
                        final_text = redact(result)
                    else:
                        final_text = redact("".join(assistant_parts))
                    if final_text:
                        session["messages"].append({"role": "assistant", "text": final_text, "timestamp": now()})
                        self.emit(session["id"], "message", {"role": "assistant", "text": final_text})
            return_code = await proc.wait()
            await stderr_task
            stderr = bytes(stderr_tail).decode("utf-8", errors="replace")
            if return_code != 0:
                safe_stderr = redact(stderr[-2000:]).lower()
                if "login" in safe_stderr or "auth" in safe_stderr or "401" in safe_stderr or "403" in safe_stderr:
                    raise RuntimeErrorSafe("Claude Code needs an account sign-in. Run `claude auth login`, then reconnect.")
                raise RuntimeErrorSafe("Claude Code could not complete this turn. Check the CLI version, account access and project permissions.")
            session["claude_started"] = True
            self.state.release(session["id"], "idle")
            self.emit(session["id"], "turn_completed", {"session_id": session["id"]})
            self.state.save()
        except asyncio.CancelledError:
            if proc.returncode is None:
                proc.terminate()
            raise
        finally:
            self.processes.pop(session["id"], None)
            if proc.returncode is None:
                proc.terminate()
                with suppress(ProcessLookupError, asyncio.TimeoutError):
                    await asyncio.wait_for(proc.wait(), timeout=3)
            if not stderr_task.done():
                stderr_task.cancel()
            self.state.save()

    async def interrupt(self, sid):
        proc = self.processes.get(sid)
        if proc and proc.returncode is None:
            if os.name == "nt":
                taskkill = shutil.which("taskkill")
                if taskkill:
                    try:
                        killer = await asyncio.create_subprocess_exec(taskkill, "/PID", str(proc.pid), "/T", "/F", stdin=asyncio.subprocess.DEVNULL, stdout=asyncio.subprocess.DEVNULL, stderr=asyncio.subprocess.DEVNULL, creationflags=0x08000000)
                        await asyncio.wait_for(killer.wait(), timeout=5)
                    except (OSError, asyncio.TimeoutError):
                        proc.terminate()
                else:
                    proc.terminate()
            else:
                proc.send_signal(signal.SIGTERM)
            try:
                await asyncio.wait_for(proc.wait(), timeout=5)
            except asyncio.TimeoutError:
                proc.kill()
        self.state.release(sid, "interrupted")

    async def archive(self, sid):
        raise RuntimeErrorSafe("Claude Code keeps its native session history. Archive or hide this conversation in DevPulse.")

    async def decide(self, approval, decision, option_id=None):
        raise RuntimeErrorSafe("Claude Code print-mode approvals are handled by its permission mode. Use Plan or Agent mode explicitly.")

    async def dispose(self):
        for sid in list(self.processes):
            await self.interrupt(sid)
        await super().dispose()
