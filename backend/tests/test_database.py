import pytest
from sqlalchemy.exc import DBAPIError
from sqlmodel import Session

from kinetype.database import build_engine, normalize_database_url
from kinetype.modules.samples.models import Sample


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
    engine = build_engine("sqlite://")

    with engine.connect() as connection:
        foreign_keys_enabled = connection.exec_driver_sql("PRAGMA foreign_keys").scalar_one()

    engine.dispose()

    assert foreign_keys_enabled == 1


def test_postgres_engine_checks_connections_before_use() -> None:
    engine = build_engine("postgresql://user:password@db:5432/kinetype")

    assert engine.pool._pre_ping is True

    engine.dispose()


def test_failed_write_keeps_the_values_out_of_the_error(client) -> None:
    typed_text = "a sentence nobody else may read"

    with (
        pytest.raises(DBAPIError) as failure,
        Session(client.app.state.engine) as db,
    ):
        db.add(
            Sample(user_id=404, sentence_id=404, purpose="enroll", typed_text=typed_text, events=[])
        )
        db.commit()

    assert "INSERT INTO samples" in str(failure.value)
    assert typed_text not in str(failure.value)
    assert typed_text not in repr(failure.value)
