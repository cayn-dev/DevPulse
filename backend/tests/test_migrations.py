"""Upgrade an existing 0.4 profile without replacing credentials or project metadata."""
from pathlib import Path
from alembic import command
from alembic.config import Config
from sqlalchemy import create_engine, text
from app.core.config import settings

def test_upgrade_keeps_existing_profile_and_project_files(tmp_path, monkeypatch):
    backend = Path(__file__).resolve().parents[1]
    dbfile = tmp_path / "profile.db"
    monkeypatch.setattr(settings, "database_url", "sqlite:///" + dbfile.as_posix())
    config = Config(str(backend / "alembic.ini"))
    config.set_main_option("script_location", str(backend / "alembic"))
    command.upgrade(config, "20261113_0006")
    engine = create_engine(settings.database_url)
    project = tmp_path / "my-project"
    project.mkdir()
    source = project / "README.md"
    source.write_text("Keep my work", encoding="utf-8")
    with engine.begin() as db:
        db.execute(text("INSERT INTO users (id, github_id, login, name, created_at, updated_at) VALUES ('owner', 123, 'developer', 'Name', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)"))
        db.execute(text("INSERT INTO oauth_connections (id, user_id, encrypted_access_token, scopes) VALUES ('github', 'owner', 'encrypted-original-token', '[]')"))
        db.execute(text("INSERT INTO local_projects (id, user_id, name, description, path, created_at, last_opened) VALUES ('project', 'owner', 'My Project', '', :path, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)"), {"path": str(project)})
    command.upgrade(config, "head")
    with engine.connect() as db:
        assert db.execute(text("SELECT encrypted_access_token FROM oauth_connections")).scalar() == "encrypted-original-token"
        assert db.execute(text("SELECT path FROM local_projects")).scalar() == str(project)
        assert db.execute(text("SELECT COUNT(*) FROM users")).scalar() == 1
        assert db.execute(text("SELECT COUNT(*) FROM account_identities")).scalar() == 0
        assert db.execute(text("SELECT COUNT(*) FROM github_accounts")).scalar() == 0
    engine.dispose()
    assert source.read_text(encoding="utf-8") == "Keep my work"
