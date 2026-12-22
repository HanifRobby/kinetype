from collections.abc import Iterator

import pytest
from sqlalchemy import Engine, text

from kinetype.database import build_engine
from kinetype.migrate import main
from kinetype.settings import get_settings


@pytest.fixture
def migrate_engine(database_url, tmp_path, monkeypatch) -> Iterator[Engine]:
    url = database_url if database_url != "sqlite://" else f"sqlite:///{tmp_path / 'migrate.db'}"
    monkeypatch.setenv("KINETYPE_SECRET_KEY", "test")
    monkeypatch.setenv("KINETYPE_DATABASE_URL", url)
    get_settings.cache_clear()
    engine = build_engine(url)

    yield engine

    engine.dispose()
    get_settings.cache_clear()


def test_migrate_command_prepares_the_database(migrate_engine):
    main()

    with migrate_engine.connect() as connection:
        assert connection.scalar(text("SELECT count(*) FROM alembic_version")) == 1
        assert connection.scalar(text("SELECT count(*) FROM sentences")) > 0


def test_rollback_to_an_older_build_does_not_fail_in_the_migrate_step(migrate_engine):
    main()
    with migrate_engine.begin() as connection:
        connection.execute(text("UPDATE alembic_version SET version_num = '9999_newer_app'"))

    assert not main()

    with migrate_engine.connect() as connection:
        version = connection.scalar(text("SELECT version_num FROM alembic_version"))
        assert version == "9999_newer_app"
