from sqlalchemy import text

from kinetype.database import build_engine
from kinetype.migrate import main
from kinetype.settings import get_settings


def test_migrate_command_reuses_prepare_database(database_url, tmp_path, monkeypatch) -> None:
    url = database_url if database_url != "sqlite://" else f"sqlite:///{tmp_path / 'migrate.db'}"
    monkeypatch.setenv("KINETYPE_SECRET_KEY", "test")
    monkeypatch.setenv("KINETYPE_DATABASE_URL", url)
    get_settings.cache_clear()
    try:
        assert main([]) == 0
        engine = build_engine(url)
        with engine.connect() as connection:
            count = connection.execute(text("SELECT count(*) FROM alembic_version")).scalar_one()
            assert count == 1
        engine.dispose()
    finally:
        get_settings.cache_clear()
