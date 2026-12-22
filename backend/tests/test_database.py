import pytest

import kinetype.database as database
from kinetype.database import normalize_database_url


@pytest.mark.parametrize("scheme", ["postgres", "postgresql"])
def test_normalizes_postgres_urls_to_psycopg_without_losing_parts(scheme: str) -> None:
    url = normalize_database_url(f"{scheme}://user:p%40ss@db:5432/kinetype?sslmode=require")

    assert url.drivername == "postgresql+psycopg"
    assert url.username == "user"
    assert url.password == "p@ss"
    assert url.query == {"sslmode": "require"}


@pytest.mark.parametrize("driver", ["postgresql+psycopg", "postgresql+psycopg2"])
def test_keeps_explicit_postgres_driver(driver: str) -> None:
    assert normalize_database_url(f"{driver}://db/kinetype").drivername == driver


def test_keeps_sqlite_url() -> None:
    assert normalize_database_url("sqlite:///./kinetype.db").drivername == "sqlite"


def test_sqlite_engine_enables_foreign_keys() -> None:
    engine = database.build_engine("sqlite://")

    with engine.connect() as connection:
        foreign_keys_enabled = connection.exec_driver_sql("PRAGMA foreign_keys").scalar_one()

    engine.dispose()

    assert foreign_keys_enabled == 1
