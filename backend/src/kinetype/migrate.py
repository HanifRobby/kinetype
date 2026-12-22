import sys

from kinetype.app import prepare_database
from kinetype.database import build_engine
from kinetype.settings import get_settings


def main(argv: list[str] | None = None) -> int:
    if argv:
        print("Usage: kinetype-migrate", file=sys.stderr)
        return 2

    settings = get_settings()
    engine = build_engine(settings.database_url)
    try:
        if not prepare_database(engine):
            print("Database is from a newer version. No migration was run.", file=sys.stderr)
            return 1
    finally:
        engine.dispose()

    return 0
