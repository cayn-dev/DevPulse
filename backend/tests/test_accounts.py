import time
from unittest.mock import AsyncMock
import pytest
from fastapi import HTTPException
from app.api import account, connect
from app.core.config import settings
from app.core.security import decrypt_secret
from app.models import OAuthConnection, User
from app.models.account import AccountIdentity, GitHubAccount
from app.models.projects import LocalProject
from test_ai_workspace import env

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


def test_legacy_disconnect_only_removes_github_connection(env, tmp_path):
    client, db, user = env
    db.add(LocalProject(user_id=user.id, name="Retained", description="", path=str(tmp_path)))
    db.commit()
    result = client.delete("/auth/account")
    assert result.status_code == 200
    assert db.query(User).count() == 1 and db.query(LocalProject).count() == 1
    assert db.query(OAuthConnection).count() == 0
    assert client.get("/api/me").status_code == 200
