import logging
from pathlib import Path

from alembic import command
from alembic.config import Config
from alembic.migration import MigrationContext
from alembic.script import ScriptDirectory
from sqlalchemy import inspect
from sqlalchemy.engine import Engine
from sqlmodel import SQLModel

logger = logging.getLogger(__name__)

LEGACY_SQLITE_DATABASE_MESSAGE = (
    "This SQLite database has no Alembic version and was not changed. "
    "If its data is not needed, rename the database file and start again. "
    "To keep the data, start the backend once using commit f48c934, then from backend run "
    "`uv run alembic -c pyproject.toml stamp 0001_initial_schema`, and start the new version."
)


def missing_columns(engine: Engine) -> list[str]:
    inspector = inspect(engine)
    existing_tables = set(inspector.get_table_names())
    missing = []
    for name, table in SQLModel.metadata.tables.items():
        columns = inspector.get_columns(name) if name in existing_tables else []
        existing_columns = {column["name"] for column in columns}
        missing += [
            f"{name}.{column.name}"
            for column in table.columns
            if column.name not in existing_columns
        ]

    return sorted(missing)


def accept_unknown_revision(engine: Engine, revisions: str) -> None:
    missing = missing_columns(engine)
    if missing:
        raise RuntimeError(
            f"The database revision {revisions} is not known to this version of the app, and "
            f"the database does not have: {', '.join(missing)}. The database was not changed. "
            "Check KINETYPE_DATABASE_URL or start a newer version of the app."
        )

    logger.warning(
        "The database revision %s is not known to this version of the app. It is probably from "
        "a newer version. Migrations and the sentence list were skipped.",
        revisions,
    )


def run_migrations(engine: Engine) -> bool:
    if engine.dialect.name == "sqlite":
        tables = set(inspect(engine).get_table_names())
        if tables and "alembic_version" not in tables:
            raise RuntimeError(LEGACY_SQLITE_DATABASE_MESSAGE)

    config = Config()
    config.set_main_option("script_location", str(Path(__file__).parent))
    known_revisions = {
        script.revision for script in ScriptDirectory.from_config(config).walk_revisions()
    }
    with engine.connect() as connection:
        current_revisions = set(MigrationContext.configure(connection).get_current_heads())

    if not current_revisions <= known_revisions:
        accept_unknown_revision(engine, ", ".join(sorted(current_revisions)))
        return False

    with engine.connect() as connection:
        config.attributes["connection"] = connection
        command.upgrade(config, "head")

    return True
