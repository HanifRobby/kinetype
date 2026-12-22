from kinetype.app import prepare_database
from kinetype.database import build_engine
from kinetype.settings import get_settings


def main() -> None:
    engine = build_engine(get_settings().database_url)
    try:
        prepare_database(engine)
    finally:
        engine.dispose()
