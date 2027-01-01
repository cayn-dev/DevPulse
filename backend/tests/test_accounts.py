import asyncio
import time
from unittest.mock import AsyncMock
import pytest
import httpx
from fastapi import HTTPException
from app.api import account, connect
from app.core.config import settings
from app.core.security import decrypt_secret
from app.models import OAuthConnection, User
from app.models.account import AccountIdentity, GitHubAccount
from app.models.projects import LocalProject
from test_ai_workspace import env

@pytest.fixture(autouse=True)
def isolated_account_state(monkeypatch):
    monkeypatch.setattr(account, "managed_config", {})
    monkeypatch.setattr(account, "managed_retry_at", float("inf"))
    monkeypatch.setattr(account, "attempts", {})
    monkeypatch.setattr(account, "flows", {})
    monkeypatch.setattr(account, "refresh_locks", {})
    monkeypatch.setattr(account, "provider_cache", {})

def token_response():
    return {"access_token": "private-access", "refresh_token": "private-refresh", "expires_in": 3600,
            "user": {"id": "subject-123", "email": "dev@example.com", "email_confirmed_at": "now", "user_metadata": {"name": "Developer"}}}

def test_account_requires_origin_and_never_returns_credentials(env, monkeypatch):
    client, db, user = env
    remote = AsyncMock(return_value=token_response())
    monkeypatch.setattr(account, "remote", remote)
    result = client.post("/api/account/sign-in", json={"email": "dev@example.com", "password": "strong-test-password"})
    assert result.status_code == 200, result.text
    assert "private-access" not in result.text and "private-refresh" not in result.text
    row = db.query(AccountIdentity).one()
    assert row.user_id == user.id
    assert row.encrypted_tokens != "private-access"
    assert "private-refresh" in decrypt_secret(row.encrypted_tokens)
    assert db.query(OAuthConnection).count() == 1
    assert client.post("/api/account/sign-out", json={}, headers={"Origin": "https://attacker.example"}).status_code == 403
    assert db.query(AccountIdentity).count() == 1
    assert client.post("/api/account/sign-out", json={}).status_code == 200
    assert db.query(AccountIdentity).count() == 0
    assert db.query(OAuthConnection).count() == 1
    assert db.query(User).count() == 1

def test_account_provider_rejects_private_hosts_and_service_keys():
    for data in [{"url": "http://127.0.0.1", "key": "x"}, {"url": "https://evil.example", "key": "x"},
                 {"url": "https://example.supabase.co", "key": "sb_secret_private"}]:
        with pytest.raises(HTTPException):
            account.validate_config(data)
    account.validate_config({"url": "https://example.supabase.co", "key": "sb_publishable_" + "a" * 40})

def test_oauth_callback_is_one_time_and_pkce_bound(env, monkeypatch):
    client, db, user = env
    remote = AsyncMock(return_value=token_response())
    monkeypatch.setattr(account, "remote", remote)
    account.flows["nonce"] = {"user": user.id, "verifier": "private-verifier", "expires": time.monotonic() + 60}
    result = client.get("/api/account/callback?flow=nonce&code=authorization-code")
    assert result.status_code == 200
    assert "private" not in result.text
    assert remote.await_args.args[2]["code_verifier"] == "private-verifier"
    assert client.get("/api/account/callback?flow=nonce&code=authorization-code").status_code == 400
    assert db.query(AccountIdentity).count() == 1

def test_missing_provider_does_not_block_local_workspace(env, monkeypatch, tmp_path):
    client, _, _ = env
    monkeypatch.setattr(settings, "devpulse_data_dir", str(tmp_path))
    monkeypatch.setattr(settings, "supabase_url", "")
    result = client.get("/api/account")
    assert result.status_code == 200 and result.json()["configured"] is False
    assert client.get("/api/me").status_code == 200

def test_connect_switch_disconnect_preserves_projects(env, monkeypatch, tmp_path):
    client, db, user = env
    project = LocalProject(user_id=user.id, name="Keep", description="", path=str(tmp_path))
    db.add(project)
    db.commit()
    fake = AsyncMock()
    fake.profile.return_value = {"id": 456, "login": "second", "name": "Second"}
    monkeypatch.setattr(connect, "GitHubClient", lambda token: fake)
    monkeypatch.setattr(connect, "sync_public_repositories", AsyncMock())
    result = client.post("/auth/token", json={"token": "new-personal-token"})
    assert result.status_code == 200, result.text
    assert db.query(User).count() == 1
    assert db.query(LocalProject).one().user_id == user.id
    rows = client.get("/api/github/accounts").json()
    assert len(rows) == 2 and sum(x["active"] for x in rows) == 1
    assert "token" not in str(rows)
    second = next(r for r in rows if r["active"])
    assert client.delete("/api/github/accounts/" + second["id"]).status_code == 200
    assert db.query(OAuthConnection).count() == 0
    assert db.query(LocalProject).count() == 1 and db.query(User).count() == 1
    assert db.query(GitHubAccount).count() == 1
    assert client.get("/api/me").json()["github_connected"] is False

def test_auth_validation_never_echoes_password(env):
    client, _, _ = env
    result = client.post("/api/account/sign-in", json={"email": "invalid", "password": "private"})
    assert result.status_code == 422
    assert "private" not in result.text

def test_account_reports_unresolvable_supabase_project(monkeypatch):
    monkeypatch.setattr(account, "config", lambda: {"url": "https://example.supabase.co", "key": "sb_publishable_" + "a" * 40})
    request = httpx.Request("GET", "https://example.supabase.co/auth/v1/settings")
    error = httpx.ConnectError("provider unavailable", request=request)
    error.__cause__ = OSError(11001, "name not resolved")

    class FailingClient:
        async def __aenter__(self):
            return self
        async def __aexit__(self, *args):
            return False
        async def request(self, *args, **kwargs):
            raise error

    monkeypatch.setattr(account.httpx, "AsyncClient", lambda **kwargs: FailingClient())
    with pytest.raises(HTTPException) as raised:
        asyncio.run(account.remote("GET", "settings"))
    assert raised.value.status_code == 502
    assert "Project URL is correct and that the project is active" in raised.value.detail
    assert "example.supabase.co" not in raised.value.detail


def test_legacy_disconnect_only_removes_github_connection(env, tmp_path):
    client, db, user = env
    db.add(LocalProject(user_id=user.id, name="Retained", description="", path=str(tmp_path)))
    db.commit()
    result = client.delete("/auth/account")
    assert result.status_code == 200
    assert db.query(User).count() == 1 and db.query(LocalProject).count() == 1
    assert db.query(OAuthConnection).count() == 0
    assert client.get("/api/me").status_code == 200


def test_github_identity_uses_pkce_without_requesting_repository_scopes(env, monkeypatch):
    from urllib.parse import urlparse, parse_qs
    client, _, user = env
    monkeypatch.setattr(account, "enabled_providers", AsyncMock(return_value={"github": True}))
    monkeypatch.setattr(account, "config", lambda: {"url": "https://example.supabase.co"})
    result = client.post("/api/account/oauth", json={"provider": "github"})
    assert result.status_code == 200
    query = parse_qs(urlparse(result.json()["url"]).query)
    assert query["provider"] == ["github"]
    assert query["code_challenge_method"] == ["s256"]
    assert "scope" not in query
    assert len(account.flows) == 1
    assert next(iter(account.flows.values()))["user"] == user.id


def test_blank_profile_name_does_not_call_provider(env, monkeypatch):
    client, _, _ = env
    remote = AsyncMock()
    monkeypatch.setattr(account, "remote", remote)
    result = client.patch("/api/account", json={"name": "   "})
    assert result.status_code == 422
    remote.assert_not_awaited()


def test_managed_discovery_rejects_secret_keys_and_uses_fixed_host(monkeypatch):
    import asyncio
    import httpx
    from unittest.mock import MagicMock
    monkeypatch.setattr(settings, "devpulse_desktop", True)
    monkeypatch.setattr(account, "config", lambda: {})
    monkeypatch.setattr(account, "managed_retry_at", 0)
    client = AsyncMock()
    client.get.return_value = httpx.Response(200, json={"configured": True, "url": "https://example.supabase.co", "key": "sb_secret_never-distribute"})
    wrapper = MagicMock()
    wrapper.__aenter__.return_value = client
    monkeypatch.setattr(httpx, "AsyncClient", lambda **kwargs: wrapper)
    asyncio.run(account.discover_managed_config())
    assert account.managed_config == {}
    assert client.get.await_args.args[0] == "https://devpulse-workspace-cayn176.vercel.app/api/account-gateway?route=configuration"
    monkeypatch.setattr(account, "managed_retry_at", 0)
    client.get.return_value = httpx.Response(200, json={"configured": True, "url": "https://example.supabase.co", "key": "sb_publishable_" + "a" * 40})
    asyncio.run(account.discover_managed_config())
    assert account.managed_config["url"] == "https://example.supabase.co"


def test_revoked_account_session_does_not_remove_local_projects(env, monkeypatch, tmp_path):
    client, db, user = env
    account.store(db, user, token_response())
    db.add(LocalProject(user_id=user.id, name="Retained", description="", path=str(tmp_path)))
    db.commit()
    monkeypatch.setattr(account, "config", lambda: {"url": "https://example.supabase.co", "key": "sb_publishable_" + "a" * 40})
    monkeypatch.setattr(account, "enabled_providers", AsyncMock(return_value={"github": True}))
    monkeypatch.setattr(account, "remote", AsyncMock(side_effect=HTTPException(401, "Session expired.")))
    result = client.get("/api/account")
    assert result.status_code == 200 and result.json()["account"] is None
    assert db.query(LocalProject).count() == 1 and db.query(OAuthConnection).count() == 1
