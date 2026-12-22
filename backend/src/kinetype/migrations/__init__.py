from pathlib import Path

from alembic import command
from alembic.config import Config
from alembic.migration import MigrationContext
from alembic.script import ScriptDirectory
from sqlalchemy import inspect
from sqlalchemy.engine import Engine

LEGACY_SQLITE_DATABASE_MESSAGE = (
    "This SQLite database has no Alembic version and was not changed. "
    "If its data is not needed, rename the database file and start again. "
    "To keep the data, start the backend once using commit f48c934, then from backend run "
    "`uv run alembic -c pyproject.toml stamp 0001_initial_schema`, and start the new version."
)


def run_migrations(engine: Engine) -> None:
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
        return

    with engine.connect() as connection:
        config.attributes["connection"] = connection
        command.upgrade(config, "head")
