"""Independent account authentication. GitHub and local project ownership are unchanged."""
import asyncio
import base64
import json
import re
import socket
import time
from pathlib import Path
from urllib.parse import urlencode

import httpx
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import HTMLResponse
from pydantic import BaseModel, Field, SecretStr
from sqlalchemy.orm import Session
from app.api.deps import current_user, require_same_origin
from app.api.local_access import local_owner
from app.core.config import settings
from app.core.database import get_db
from app.core.security import create_pkce_pair, random_secret, encrypt_secret, decrypt_secret
from app.models import User
from app.models.account import AccountIdentity

router = APIRouter(prefix="/api/account")
flows = {}
attempts = {}
refresh_locks = {}
provider_cache = {}
managed_config = {}
managed_retry_at = 0.0

def dns_resolution_failed(error):
    seen = set()
    dns_codes = {code for code in (getattr(socket, "EAI_NONAME", None), getattr(socket, "EAI_NODATA", None), getattr(socket, "EAI_AGAIN", None), 11001) if code is not None}
    current = error
    while current is not None and id(current) not in seen:
        seen.add(id(current))
        if isinstance(current, socket.gaierror):
            return True
        if getattr(current, "errno", None) in dns_codes:
            return True
        current = current.__cause__ or current.__context__
    return False

def config():
    data = {"url": settings.supabase_url, "key": settings.supabase_publishable_key.get_secret_value()}
    if settings.devpulse_data_dir:
        file = Path(settings.devpulse_data_dir) / "account-provider.json"
        if file.is_file():
            try:
                data = json.loads(file.read_text(encoding="utf-8"))
            except (ValueError, OSError):
                pass
    return data if data.get("url") and data.get("key") else managed_config or data

async def discover_managed_config():
    global managed_retry_at
    if config().get("url") or not settings.devpulse_desktop or time.monotonic() < managed_retry_at:
        return
    managed_retry_at = time.monotonic() + 60
    try:
        async with httpx.AsyncClient(timeout=5, follow_redirects=False) as client:
            reply = await client.get("https://devpulse-workspace-cayn176.vercel.app/api/account-gateway?route=configuration")
        if reply.status_code == 200 and len(reply.content) < 4000:
            value = reply.json()
            if isinstance(value, dict) and value.get("configured"):
                validate_config(value)
                managed_config.update(url=value["url"], key=value["key"])
    except (httpx.HTTPError, ValueError, HTTPException):
        pass

def validate_config(data):
    if not isinstance(data.get("url"), str) or not re.fullmatch(r"https://[a-z0-9-]+\.supabase\.co", data.get("url", "")):
        raise HTTPException(400, "Use the HTTPS project URL from your Supabase dashboard.")
    key = data.get("key", "")
    if not isinstance(key, str):
        raise HTTPException(400, "Use a Supabase publishable key.")
    if key.startswith("sb_publishable_") and 25 < len(key) < 500:
        return
    try:
        payload = json.loads(base64.urlsafe_b64decode(key.split(".")[1] + "==="))
        if payload.get("role") == "anon":
            return
    except (ValueError, IndexError):
        pass
    raise HTTPException(400, "Use a Supabase publishable or anon key. Secret and service-role keys are not accepted.")

async def remote(method, endpoint, data=None, token=None):
    cfg = config()
    if not cfg.get("url") or not cfg.get("key"):
        raise HTTPException(503, "DevPulse accounts are not configured. The administrator must finish account setup; local work remains available.")
    validate_config(cfg)
    headers = {"apikey": cfg["key"], "Content-Type": "application/json"}
    if token:
        headers["Authorization"] = "Bearer " + token
    try:
        async with httpx.AsyncClient(timeout=20, follow_redirects=False) as client:
            result = await client.request(method, cfg["url"] + "/auth/v1/" + endpoint, headers=headers, json=data)
        if result.status_code >= 400:
            if result.status_code == 429:
                raise HTTPException(429, "Too many authentication attempts. Wait before trying again.")
            raise HTTPException(401 if result.status_code in (400, 401, 403, 422) else 502,
                                "Authentication could not be completed. Check your details, email verification and enabled provider settings.")
        return result.json() if result.content else {}
    except (httpx.HTTPError, ValueError) as exc:
        if dns_resolution_failed(exc):
            raise HTTPException(502, "The Supabase project URL could not be resolved. Check that the Project URL is correct and that the project is active. Your local workspace remains available.") from exc
        raise HTTPException(502, "The account provider is unavailable. Your local workspace is still accessible.") from exc

async def enabled_providers():
    cfg = config()
    cache_key = cfg.get("url", "") + cfg.get("key", "")
    cached = provider_cache.get(cache_key)
    if cached and time.monotonic() - cached[0] < 60:
        return cached[1]
    value = (await remote("GET", "settings")).get("external", {})
    provider_cache.clear()
    provider_cache[cache_key] = (time.monotonic(), value)
    return value

def limit(user):
    now = time.monotonic()
    attempts[user.id] = [t for t in attempts.get(user.id, []) if now - t < 60]
    if len(attempts[user.id]) >= 10:
        raise HTTPException(429, "Please wait a minute before trying again.")
    attempts[user.id].append(now)

def identity(db, user):
    return db.query(AccountIdentity).filter_by(user_id=user.id).one_or_none()

def summary(row):
    return {"id": row.subject, "email": row.email, "name": row.name, "verified": row.verified} if row else None

def store(db, user, data):
    profile = data.get("user") or {}
    if not data.get("access_token") or not data.get("refresh_token") or not profile.get("id"):
        raise HTTPException(401, "The provider did not return a usable session.")
    row = identity(db, user)
    if row is None:
        row = AccountIdentity(user_id=user.id)
        db.add(row)
    row.subject = profile["id"]
    row.email = profile.get("email", "")
    row.name = str(profile.get("user_metadata", {}).get("name") or profile.get("user_metadata", {}).get("full_name") or "")[:200]
    row.verified = bool(profile.get("email_confirmed_at"))
    row.encrypted_tokens = encrypt_secret(json.dumps({"access_token": data["access_token"], "refresh_token": data["refresh_token"]}))
    row.expires_at = int(time.time()) + min(int(data.get("expires_in", 3600)), 86400)
    db.commit()
    return row

async def access(db, user):
    async with refresh_locks.setdefault(user.id, asyncio.Lock()):
        row = identity(db, user)
        if not row:
            raise HTTPException(401, "Sign in to your DevPulse account first.")
        tokens = json.loads(decrypt_secret(row.encrypted_tokens))
        if row.expires_at < time.time() + 60:
            row = store(db, user, await remote("POST", "token?grant_type=refresh_token", {"refresh_token": tokens["refresh_token"]}))
            tokens = json.loads(decrypt_secret(row.encrypted_tokens))
        return tokens["access_token"]

@router.get("")
async def status(user: User = Depends(current_user), db: Session = Depends(get_db)):
    await discover_managed_config()
    cfg = config()
    row = identity(db, user)
    problem = ""
    providers = {}
    if cfg.get("url") and cfg.get("key"):
        try:
            providers = await enabled_providers()
            if row:
                await remote("GET", "user", token=await access(db, user))
        except HTTPException as exc:
            problem = exc.detail
            if row and exc.status_code == 401:
                db.delete(row)
                db.commit()
                row = None
    return {"configured": bool(cfg.get("url") and cfg.get("key")), "account": summary(row),
            "providers": {name: bool(providers.get(name)) for name in ("google", "apple", "github")},
            "error": problem, "project_url": cfg.get("url", ""), "local": settings.devpulse_desktop, "managed": bool(managed_config) and cfg == managed_config}

class ProviderSetup(BaseModel):
    url: str = Field(max_length=200)
    key: SecretStr

@router.put("/provider", dependencies=[Depends(require_same_origin)])
async def provider(body: ProviderSetup, user: User = Depends(local_owner), db: Session = Depends(get_db)):
    if identity(db, user):
        raise HTTPException(409, "Sign out of the DevPulse account before changing its provider.")
    data = {"url": body.url.rstrip("/"), "key": body.key.get_secret_value().strip()}
    validate_config(data)
    # Validate against the selected fixed Supabase host before persisting public configuration.
    async with httpx.AsyncClient(timeout=15, follow_redirects=False) as client:
        try:
            response = await client.get(data["url"] + "/auth/v1/settings", headers={"apikey": data["key"]})
            if response.status_code != 200:
                raise HTTPException(400, "The project did not accept this publishable key.")
        except httpx.HTTPError as exc:
            raise HTTPException(502, "Supabase could not be reached.") from exc
    file = Path(settings.devpulse_data_dir) / "account-provider.json"
    temporary = file.with_suffix(".tmp")
    temporary.write_text(json.dumps(data), encoding="utf-8")
    temporary.replace(file)
    return {"ok": True}

class Credentials(BaseModel):
    email: str = Field(min_length=3, max_length=320, pattern=r"^[^\s@]+@[^\s@]+\.[^\s@]+$")
    password: SecretStr = Field(min_length=8, max_length=256)
    name: str = Field(default="", max_length=200)

@router.post("/sign-in", dependencies=[Depends(require_same_origin)])
async def sign_in(body: Credentials, user: User = Depends(current_user), db: Session = Depends(get_db)):
    limit(user)
    row = store(db, user, await remote("POST", "token?grant_type=password", {"email": body.email, "password": body.password.get_secret_value()}))
    return {"account": summary(row)}

@router.post("/sign-up", dependencies=[Depends(require_same_origin)])
async def sign_up(body: Credentials, user: User = Depends(current_user), db: Session = Depends(get_db)):
    limit(user)
    data = await remote("POST", "signup", {"email": body.email, "password": body.password.get_secret_value(), "data": {"name": body.name}})
    if data.get("access_token"):
        return {"account": summary(store(db, user, data)), "verification_required": False}
    return {"account": None, "verification_required": True}

class Email(BaseModel):
    email: str = Field(min_length=3, max_length=320, pattern=r"^[^\s@]+@[^\s@]+\.[^\s@]+$")

@router.post("/recover", dependencies=[Depends(require_same_origin)])
async def recover(body: Email, user: User = Depends(current_user)):
    limit(user)
    await remote("POST", "recover", {"email": body.email})
    return {"ok": True}

@router.post("/resend", dependencies=[Depends(require_same_origin)])
async def resend(body: Email, user: User = Depends(current_user)):
    limit(user)
    await remote("POST", "resend", {"type": "signup", "email": body.email})
    return {"ok": True}

class Verification(Email):
    token: SecretStr = Field(min_length=6, max_length=16)
    kind: str = Field(pattern="^(signup|recovery)$")
    password: SecretStr = Field(default="", max_length=256)

@router.post("/verify", dependencies=[Depends(require_same_origin)])
async def verify(body: Verification, user: User = Depends(current_user), db: Session = Depends(get_db)):
    limit(user)
    if body.kind == "recovery" and len(body.password.get_secret_value()) < 8:
        raise HTTPException(400, "Use at least eight characters for the new password.")
    data = await remote("POST", "verify", {"type": body.kind, "email": body.email, "token": body.token.get_secret_value()})
    if body.kind == "recovery":
        await remote("PUT", "user", {"password": body.password.get_secret_value()}, token=data.get("access_token"))
    return {"account": summary(store(db, user, data))}

class Profile(BaseModel):
    name: str = Field(min_length=1, max_length=200)

@router.patch("", dependencies=[Depends(require_same_origin)])
async def profile(body: Profile, user: User = Depends(current_user), db: Session = Depends(get_db)):
    name = body.name.strip()
    if not name:
        raise HTTPException(422, "Enter your display name.")
    token = await access(db, user)
    await remote("PUT", "user", {"data": {"name": name}}, token)
    row = identity(db, user)
    row.name = body.name.strip()
    db.commit()
    return {"account": summary(row)}

@router.post("/sign-out", dependencies=[Depends(require_same_origin)])
async def sign_out(user: User = Depends(current_user), db: Session = Depends(get_db)):
    row = identity(db, user)
    revoked = True
    if row:
        try:
            await remote("POST", "logout?scope=local", token=json.loads(decrypt_secret(row.encrypted_tokens))["access_token"])
        except HTTPException:
            revoked = False
        db.delete(row)
        db.commit()
    for key, flow in list(flows.items()):
        if flow["user"] == user.id:
            flows.pop(key, None)
    return {"ok": True, "remote_revoked": revoked}

class OAuthProvider(BaseModel):
    provider: str = Field(pattern="^(google|apple|github)$")

@router.post("/oauth", dependencies=[Depends(require_same_origin)])
async def oauth(body: OAuthProvider, user: User = Depends(current_user)):
    limit(user)
    enabled = await enabled_providers()
    if not enabled.get(body.provider):
        raise HTTPException(409, "This sign-in provider is not enabled yet. Choose another available method.")
    for key, flow in list(flows.items()):
        if flow["expires"] < time.monotonic():
            flows.pop(key, None)
    verifier, challenge = create_pkce_pair()
    nonce = random_secret()
    flows[nonce] = {"user": user.id, "verifier": verifier, "expires": time.monotonic() + 600}
    callback = settings.frontend_origin + "/api/account/callback?flow=" + nonce
    return {"url": config()["url"] + "/auth/v1/authorize?" + urlencode({"provider": body.provider, "redirect_to": callback, "code_challenge": challenge, "code_challenge_method": "s256"})}

@router.get("/callback", response_class=HTMLResponse)
async def callback(flow: str = "", code: str = "", db: Session = Depends(get_db)):
    pending = flows.pop(flow, None)
    if not pending or pending["expires"] < time.monotonic() or not code or len(code) > 4096:
        raise HTTPException(400, "This sign-in link is invalid or expired. Start again in DevPulse.")
    user = db.get(User, pending["user"])
    if not user:
        raise HTTPException(400, "The local workspace is no longer available.")
    store(db, user, await remote("POST", "token?grant_type=pkce", {"auth_code": code, "code_verifier": pending["verifier"]}))
    return "<!doctype html><title>DevPulse account</title><h1>Signed in to DevPulse</h1><p>You can close this tab and return to DevPulse.</p>"
