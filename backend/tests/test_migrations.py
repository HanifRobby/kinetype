import os
import subprocess
import sys
from pathlib import Path

import pytest
from alembic import command
from alembic.autogenerate import compare_metadata
from alembic.config import Config
from alembic.migration import MigrationContext
from sqlalchemy import Engine, inspect, text
from sqlmodel import Session, SQLModel

from kinetype import migrations
from kinetype.app import prepare_database
from kinetype.database import build_engine
from kinetype.modules.identity.models import User


def test_migrated_schema_matches_models(database_url: str) -> None:
    engine = build_engine(database_url)
    try:
        prepare_database(engine)

        with engine.connect() as connection:
            context = MigrationContext.configure(connection, opts={"compare_server_default": True})
            differences = compare_metadata(context, SQLModel.metadata)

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

        assert version == "0003_consent_and_sentences"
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


def upgrade_to(engine: Engine, revision: str) -> None:
    config = Config()
    config.set_main_option("script_location", str(Path(migrations.__file__).parent))
    with engine.begin() as connection:
        config.attributes["connection"] = connection
        command.upgrade(config, revision)


def create_first_schema_without_version(engine: Engine) -> None:
    upgrade_to(engine, "0001_initial_schema")
    with engine.begin() as connection:
        connection.execute(text("DROP TABLE alembic_version"))


def test_existing_users_have_no_consent_after_the_upgrade(database_url: str, tmp_path) -> None:
    url = database_url if database_url != "sqlite://" else f"sqlite:///{tmp_path / 'old.db'}"
    engine = build_engine(url)
    try:
        upgrade_to(engine, "0002_server_side_sessions")
        with engine.begin() as connection:
            connection.execute(
                text(
                    "INSERT INTO users (username, password_hash, learn_from_verified, created_at) "
                    "VALUES ('older', 'hash', false, CURRENT_TIMESTAMP)"
                )
            )

        upgrade_to(engine, "head")

        with engine.connect() as connection:
            row = connection.execute(
                text("SELECT username, consented_at, consent_version FROM users")
            ).one()

        assert tuple(row) == ("older", None, None)
    finally:
        engine.dispose()


def test_database_from_the_first_schema_can_be_stamped_from_the_cli(tmp_path) -> None:
    database_path = tmp_path / "current-schema.db"
    engine = build_engine(f"sqlite:///{database_path}")
    backend_path = Path(__file__).parents[1]
    try:
        create_first_schema_without_version(engine)
        with engine.begin() as connection:
            connection.execute(
                text(
                    "INSERT INTO users (username, password_hash, learn_from_verified, created_at) "
                    "VALUES ('preserved', 'hash', false, CURRENT_TIMESTAMP)"
                )
            )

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

        assert version == "0003_consent_and_sentences"
        assert username == "preserved"
    finally:
        engine.dispose()


def test_previous_app_version_can_still_add_and_delete_users(database_url: str) -> None:
    engine = build_engine(database_url)
    try:
        prepare_database(engine)
        with engine.begin() as connection:
            connection.execute(
                text(
                    "INSERT INTO users (username, password_hash, learn_from_verified, created_at) "
                    "VALUES ('older', 'hash', false, CURRENT_TIMESTAMP)"
                )
            )
            user_id = connection.execute(
                text("SELECT id FROM users WHERE username = 'older'")
            ).scalar_one()
            version = connection.execute(
                text("SELECT session_version FROM users WHERE id = :id"), {"id": user_id}
            ).scalar_one()
            connection.execute(
                text("INSERT INTO check_limits (user_id, failed_checks) VALUES (:id, 2)"),
                {"id": user_id},
            )
            connection.execute(
                text(
                    "INSERT INTO issued_sentences (user_id, purpose, sentence_id, issued_at) "
                    "SELECT :id, 'check', min(id), CURRENT_TIMESTAMP FROM sentences"
                ),
                {"id": user_id},
            )

        with engine.begin() as connection:
            connection.execute(text("DELETE FROM users WHERE id = :id"), {"id": user_id})
            limits = connection.execute(text("SELECT count(*) FROM check_limits")).scalar_one()
            issued = connection.execute(text("SELECT count(*) FROM issued_sentences")).scalar_one()

        assert issued == 0
        assert version == 0
        assert limits == 0
    finally:
        engine.dispose()


def test_database_from_a_newer_app_version_still_starts(database_url: str) -> None:
    engine = build_engine(database_url)
    try:
        prepare_database(engine)
        with engine.begin() as connection:
            connection.execute(text("UPDATE alembic_version SET version_num = '9999_newer_app'"))

        prepare_database(engine)

        with engine.connect() as connection:
            version = connection.execute(
                text("SELECT version_num FROM alembic_version")
            ).scalar_one()

        assert version == "9999_newer_app"
    finally:
        engine.dispose()


def test_newer_database_gives_a_warning_and_gets_no_sentences(database_url: str, caplog) -> None:
    engine = build_engine(database_url)
    try:
        prepare_database(engine)
        with engine.begin() as connection:
            connection.execute(text("DELETE FROM sentences"))
            connection.execute(text("UPDATE alembic_version SET version_num = '9999_newer_app'"))

        prepare_database(engine)

        with engine.connect() as connection:
            sentences = connection.execute(text("SELECT count(*) FROM sentences")).scalar_one()

        assert sentences == 0
        assert "9999_newer_app" in caplog.text
    finally:
        engine.dispose()


def test_unknown_database_without_the_needed_columns_is_refused(database_url: str) -> None:
    engine = build_engine(database_url)
    try:
        prepare_database(engine)
        with engine.begin() as connection:
            connection.execute(text("UPDATE alembic_version SET version_num = '9999_other_app'"))
            connection.execute(text("ALTER TABLE users DROP COLUMN session_version"))
            connection.execute(text("DROP TABLE check_limits"))

        with pytest.raises(RuntimeError) as error:
            prepare_database(engine)

        assert "9999_other_app" in str(error.value)
        assert "users.session_version" in str(error.value)
        assert "check_limits.user_id" in str(error.value)
    finally:
        engine.dispose()
