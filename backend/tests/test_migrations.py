import os
import subprocess
import sys
from pathlib import Path

import pytest
from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from sqlalchemy import inspect, text
from sqlmodel import Session, SQLModel

from kinetype.app import prepare_database
from kinetype.database import build_engine
from kinetype.modules.identity.models import User


def test_migrated_schema_matches_models() -> None:
    database_url = os.environ.get("KINETYPE_TEST_DATABASE_URL", "sqlite://")
    engine = build_engine(database_url)
    try:
        prepare_database(engine)

        with engine.connect() as connection:
            differences = compare_metadata(
                MigrationContext.configure(connection), SQLModel.metadata
            )

        assert differences == []
    finally:
        engine.dispose()


def test_repeated_startup_keeps_the_same_migration_version_and_sentence_count() -> None:
    engine = build_engine("sqlite://")
    try:
        prepare_database(engine)
        with engine.connect() as connection:
            sentence_count = connection.execute(text("SELECT count(*) FROM sentences")).scalar_one()

        prepare_database(engine)

        with engine.connect() as connection:
            assert "alembic_version" in inspect(connection).get_table_names()
            version = connection.execute(
                text("SELECT version_num FROM alembic_version")
            ).scalar_one()
            repeated_sentence_count = connection.execute(
                text("SELECT count(*) FROM sentences")
            ).scalar_one()

        assert version == "0001_initial_schema"
        assert repeated_sentence_count == sentence_count
    finally:
        engine.dispose()


def test_unversioned_sqlite_database_is_unchanged_and_gives_recovery_steps(tmp_path) -> None:
    database_path = tmp_path / "legacy.db"
    engine = build_engine(f"sqlite:///{database_path}")
    try:
        SQLModel.metadata.create_all(engine)
        with Session(engine) as session:
            session.add(User(username="preserved", password_hash="hash"))
            session.commit()

        tables_before = set(inspect(engine).get_table_names())

        with pytest.raises(RuntimeError) as error:
            prepare_database(engine)

        assert "not changed" in str(error.value)
        assert "rename the database file and start again" in str(error.value)
        assert "start the backend once using commit f48c934" in str(error.value)
        assert "stamp 0001_initial_schema" in str(error.value)
        assert set(inspect(engine).get_table_names()) == tables_before
        with engine.connect() as connection:
            assert (
                connection.execute(text("SELECT username FROM users")).scalar_one() == "preserved"
            )
            assert connection.execute(text("SELECT count(*) FROM sentences")).scalar_one() == 0
    finally:
        engine.dispose()


def test_current_create_all_database_can_be_stamped_from_the_cli(tmp_path) -> None:
    database_path = tmp_path / "current-schema.db"
    engine = build_engine(f"sqlite:///{database_path}")
    backend_path = Path(__file__).parents[1]
    try:
        SQLModel.metadata.create_all(engine)
        with Session(engine) as session:
            session.add(User(username="preserved", password_hash="hash"))
            session.commit()

        environment = os.environ.copy()
        environment["KINETYPE_SECRET_KEY"] = "migration-test"
        environment["KINETYPE_DATABASE_URL"] = f"sqlite:///{database_path}"
        result = subprocess.run(
            [
                sys.executable,
                "-m",
                "alembic",
                "-c",
                "pyproject.toml",
                "stamp",
                "0001_initial_schema",
            ],
            cwd=backend_path,
            env=environment,
            capture_output=True,
            text=True,
            check=False,
        )

        assert result.returncode == 0, result.stderr
        prepare_database(engine)

        with engine.connect() as connection:
            version = connection.execute(
                text("SELECT version_num FROM alembic_version")
            ).scalar_one()
            username = connection.execute(text("SELECT username FROM users")).scalar_one()

        assert version == "0001_initial_schema"
        assert username == "preserved"
    finally:
        engine.dispose()
