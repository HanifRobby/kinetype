from alembic import context
from sqlalchemy.engine import Connection

from kinetype import app
from kinetype.database import build_engine
from kinetype.settings import get_settings

config = context.config
target_metadata = app.metadata


def run_migrations(connection: Connection) -> None:
    context.configure(connection=connection, target_metadata=target_metadata)
    with context.begin_transaction():
        context.run_migrations()


connection = config.attributes.get("connection")
if connection is None:
    engine = build_engine(get_settings().database_url)
    try:
        with engine.connect() as connection:
            run_migrations(connection)
    finally:
        engine.dispose()
else:
    run_migrations(connection)
