import json
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy.orm import Session
from app.api.deps import current_user, require_same_origin
from app.core.database import get_db
from app.core.security import decrypt_secret
from app.models import User, OAuthConnection
from app.models.account import GitHubAccount
from app.api.connect import finish_token_login, TokenLogin

router = APIRouter(prefix="/api/github/accounts")

@router.get("")
def accounts(user: User = Depends(current_user), db: Session = Depends(get_db)):
    active = db.query(OAuthConnection).filter_by(user_id=user.id).one_or_none()
    rows = db.query(GitHubAccount).filter_by(user_id=user.id).all()
    result = [{"id": r.id, "login": r.login, "active": bool(active and r.github_id == user.github_id)} for r in rows]
    if active and not any(r["active"] for r in result):
        result.insert(0, {"id": "active", "login": user.login, "active": True})
    return result

@router.post("/{account_id}/activate", dependencies=[Depends(require_same_origin)])
async def activate(account_id: str, request: Request, response: Response, user: User = Depends(current_user), db: Session = Depends(get_db)):
    row = db.query(GitHubAccount).filter_by(id=account_id, user_id=user.id).one_or_none()
    if row is None:
        raise HTTPException(404, "GitHub account unavailable.")
    return await finish_token_login(TokenLogin(token=decrypt_secret(row.encrypted_token)), request, response, db, json.loads(row.scopes_json))

@router.delete("/{account_id}", dependencies=[Depends(require_same_origin)])
def disconnect(account_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    row = db.query(GitHubAccount).filter_by(id=account_id, user_id=user.id).one_or_none()
    active = db.query(OAuthConnection).filter_by(user_id=user.id).one_or_none()
    if not row and account_id != "active":
        raise HTTPException(404, "GitHub account unavailable.")
    if active and (account_id == "active" or row.github_id == user.github_id):
        db.delete(active)
    if row:
        db.delete(row)
    db.commit()
    return {"ok": True, "revocation_required": True}
