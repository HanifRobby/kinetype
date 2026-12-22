import os
from collections.abc import Iterator
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import make_url, text
from sqlmodel import Session
from typing_factory import typed_events_for

from kinetype.app import create_app
from kinetype.database import build_engine
from kinetype.modules.identity import service as identity_service
from kinetype.modules.keystrokes.verifier import DEFAULT_VERIFIER_SETTINGS
from kinetype.settings import Settings

RHYTHM_MS = 150.0
PASSWORD = "correct horse"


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
def client(database_url: str) -> Iterator[TestClient]:
    app = create_app(Settings(secret_key="test", database_url=database_url))
    with TestClient(app) as test_client:
        yield test_client


def register_and_login(
    client: TestClient, username: str = "nadia", password: str = "correct horse"
) -> None:
    response = client.post("/api/register", json={"username": username, "password": password})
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
