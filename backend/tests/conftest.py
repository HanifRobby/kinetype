from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient
from typing_factory import typed_events_for

from kinetype.app import create_app
from kinetype.modules.keystrokes.verifier import DEFAULT_VERIFIER_SETTINGS
from kinetype.settings import Settings

RHYTHM_MS = 150.0


@pytest.fixture
def client() -> Iterator[TestClient]:
    app = create_app(Settings(secret_key="test", database_url="sqlite://"))
    with TestClient(app) as test_client:
        yield test_client


def register_and_login(
    client: TestClient, username: str = "nadia", password: str = "correct horse"
) -> None:
    response = client.post("/api/register", json={"username": username, "password": password})
    assert response.status_code == 201


def submission_for(step: dict, seed: int, rhythm_ms: float = RHYTHM_MS) -> dict:
    return {
        "sentence_id": step["sentence_id"],
        "typed_text": step["text"],
        "events": typed_events_for(step["text"], rhythm_ms, seed),
    }


def enroll_one(client: TestClient, seed: int) -> dict:
    step = client.get("/api/enroll/next").json()
    response = client.post("/api/enroll", json=submission_for(step, seed))
    assert response.status_code == 200
    return response.json()


def register_and_enroll(client: TestClient) -> None:
    register_and_login(client)
    for seed in range(DEFAULT_VERIFIER_SETTINGS.enrollment_samples):
        enroll_one(client, seed)
