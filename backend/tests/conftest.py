import os
import random
import time
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Table, make_url, text
from sqlmodel import Session, SQLModel, func, select
from typing_factory import typed_events_for

from kinetype.app import create_app
from kinetype.database import build_engine
from kinetype.modules.identity import service as identity_service
from kinetype.modules.identity.consent import CONSENT_VERSION
from kinetype.modules.keystrokes.verifier import DEFAULT_VERIFIER_SETTINGS
from kinetype.modules.sentences import service as sentences_service
from kinetype.settings import Settings, get_settings

RHYTHM_MS = 150.0
PASSWORD = "correct horse"
PUBLIC_KEY = "k3Jq9vT2mX7pL4wZ8rN1bC6yH5dF0gSa"
INVITE_CODE = "friends-only"


@pytest.fixture(autouse=True)
def seed_random() -> None:
    random.seed(0)


@pytest.fixture
def database_url() -> str:
    database_url = os.environ.get("KINETYPE_TEST_DATABASE_URL", "sqlite://")
    url = make_url(database_url)
    if url.get_backend_name() != "postgresql":
        return database_url

    if not (url.database or "").endswith("_test"):
        pytest.fail("KINETYPE_TEST_DATABASE_URL must name a database that ends in _test")

    engine = build_engine(database_url)
    with engine.begin() as connection:
        connection.execute(text("DROP SCHEMA public CASCADE"))
        connection.execute(text("CREATE SCHEMA public"))

    engine.dispose()
    return database_url


@pytest.fixture
def command_database_url(
    database_url: str, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> Iterator[str]:
    url = database_url if database_url != "sqlite://" else f"sqlite:///{tmp_path / 'command.db'}"
    monkeypatch.setenv("KINETYPE_SECRET_KEY", "test")
    monkeypatch.setenv("KINETYPE_DATABASE_URL", url)
    get_settings.cache_clear()
    yield url
    get_settings.cache_clear()


@pytest.fixture
def client(database_url: str) -> Iterator[TestClient]:
    app = create_app(Settings(secret_key="test", database_url=database_url))
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture
def public_client(database_url: str) -> Iterator[TestClient]:
    app = create_app(
        Settings(
            secret_key=PUBLIC_KEY,
            database_url=database_url,
            public=True,
            invite_code=INVITE_CODE,
        )
    )
    with TestClient(app, base_url="https://testserver") as test_client:
        yield test_client


def register_and_login(
    client: TestClient, username: str = "nadia", password: str = "correct horse"
) -> None:
    response = client.post(
        "/api/register",
        json={
            "username": username,
            "password": password,
            "invite_code": INVITE_CODE,
            "consent_version": CONSENT_VERSION,
        },
    )
    assert response.status_code == 201


def submission_for(step: dict[str, Any], seed: int, rhythm_ms: float = RHYTHM_MS) -> dict[str, Any]:
    return {
        "sentence_id": step["sentence_id"],
        "typed_text": step["text"],
        "events": typed_events_for(step["text"], rhythm_ms, seed),
    }


def enroll_one(client: TestClient, seed: int) -> dict[str, Any]:
    step = client.get("/api/enroll/next").json()
    response = client.post("/api/enroll", json=submission_for(step, seed))
    assert response.status_code == 200
    return response.json()


def register_and_enroll(client: TestClient) -> None:
    register_and_login(client)
    for seed in range(DEFAULT_VERIFIER_SETTINGS.enrollment_samples):
        enroll_one(client, seed)


def enroll_and_verify(client: TestClient, username: str = "nadia") -> list[dict[str, Any]]:
    register_and_login(client, username, PASSWORD)
    for seed in range(DEFAULT_VERIFIER_SETTINGS.enrollment_samples):
        enroll_one(client, seed)
    client.post("/api/logout")
    client.post("/api/login", json={"username": username, "password": PASSWORD})

    rejected_challenge = client.get("/api/challenge").json()
    rejected = client.post(
        "/api/challenge", json=submission_for(rejected_challenge, 1, 2 * RHYTHM_MS)
    )
    verified_challenge = client.get("/api/challenge").json()
    verified = client.post("/api/challenge", json=submission_for(verified_challenge, 2))
    assert verified.json()["status"] == "verified"
    return [rejected.json()["result"], verified.json()["result"]]


def user_id_of(client: TestClient, username: str = "nadia") -> int:
    with Session(client.app.state.engine) as db:
        user = identity_service.find_user_by_username(db, username)

    assert user is not None
    return user.id


def user_tables() -> dict[str, Table]:
    return {
        table.name: table
        for table in SQLModel.metadata.sorted_tables
        if any(key.column.table.name == "users" for key in table.foreign_keys)
    }


def row_counts(client, user_id: int) -> dict[str, int]:
    with Session(client.app.state.engine) as db:
        counts = {
            name: db.exec(
                select(func.count()).select_from(table).where(table.c.user_id == user_id)
            ).one()
            for name, table in user_tables().items()
        }
        counts["users"] = int(identity_service.find_user(db, user_id) is not None)

    return counts


def fill_every_user_table(client, username: str = "nadia") -> int:
    enroll_and_verify(client, username)
    client.patch("/api/adaptive/setting", json={"learn_from_verified": True})
    challenge = client.get("/api/challenge").json()
    outcome = client.post("/api/challenge", json=submission_for(challenge, seed=3)).json()
    assert outcome["status"] == "verified"
    client.put(f"/api/attempts/{outcome['attempt_id']}/tags", json={"tags": ["tired"]})
    client.get("/api/challenge")
    return user_id_of(client, username)


def wait_for_a_blocked_connection(client) -> None:
    blocked_connections = text(
        "SELECT count(*) FROM pg_stat_activity "
        "WHERE datname = current_database() AND wait_event_type = 'Lock'"
    )
    for _ in range(100):
        with client.app.state.engine.connect() as connection:
            blocked = connection.scalar(blocked_connections)

        if blocked:
            return

        time.sleep(0.05)

    pytest.fail("no connection waits for a lock")


class Clock:
    def __init__(self) -> None:
        self.now = datetime(2026, 12, 25, 12, 0, tzinfo=UTC)

    def __call__(self) -> datetime:
        return self.now

    def advance(self, **duration: float) -> None:
        self.now += timedelta(**duration)


@pytest.fixture
def clock(monkeypatch: pytest.MonkeyPatch) -> Clock:
    clock = Clock()
    monkeypatch.setattr(sentences_service, "utc_now", clock)
    return clock
