from sqlalchemy import ForeignKey, String, Text, Boolean, Integer
from sqlalchemy.orm import Mapped, mapped_column
from app.core.database import Base
from app.models.entities import new_id

class AccountIdentity(Base):
    __tablename__ = "account_identities"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), unique=True)
    subject: Mapped[str] = mapped_column(String(100))
    email: Mapped[str] = mapped_column(String(320))
    name: Mapped[str] = mapped_column(String(200), default="")
    verified: Mapped[bool] = mapped_column(Boolean, default=False)
    encrypted_tokens: Mapped[str] = mapped_column(Text)
    expires_at: Mapped[int] = mapped_column(Integer)

class GitHubAccount(Base):
    __tablename__ = "github_accounts"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    github_id: Mapped[int] = mapped_column(Integer)
    login: Mapped[str] = mapped_column(String(100))
    encrypted_token: Mapped[str] = mapped_column(Text)
    scopes_json: Mapped[str] = mapped_column(Text, default="[]")
