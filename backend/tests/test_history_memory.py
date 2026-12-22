import tracemalloc
from collections.abc import Callable
from typing import Any

import pytest
from conftest import register_and_enroll, submission_for, user_id_of
from httpx2 import Response
from sqlmodel import Session

from kinetype.modules.adaptive.models import LearnedCheck
from kinetype.modules.challenge.models import Attempt
from kinetype.modules.identity import service as identity_service
from kinetype.modules.samples.models import Sample

STORED_CHECKS = 150
EXTRA_KEYS = 180
MEMORY_LIMIT = 40_000_000


def with_extra_keys(submission: dict[str, Any]) -> dict[str, Any]:
    start = submission["events"][-1]["up"] + 10
    extra = [
        {"code": f"{'X' * 28}{index:04}", "key": "Y" * 32, "down": down, "up": down + 1.23456}
        for index in range(EXTRA_KEYS)
        for down in [start + index * 300.123]
    ]
    return submission | {"events": submission["events"] + extra}


def submit_someone_else(client, seed: int, extra_keys: bool = False) -> Response:
    step = client.get("/api/someone-else").json()
    submission = submission_for(step, seed)
    if extra_keys:
        submission = with_extra_keys(submission)

    return client.post("/api/someone-else", json=submission)


@pytest.fixture
def client_with_history(client):
    register_and_enroll(client)
    result = submit_someone_else(client, 50, extra_keys=True).json()["result"]
    user_id = user_id_of(client)
    with Session(client.app.state.engine) as db:
        attempt = db.get_one(Attempt, result["id"])
        sample = db.get_one(Sample, attempt.sample_id)
        samples = [Sample(**sample.model_dump(exclude={"id"})) for _ in range(STORED_CHECKS)]
        db.add_all(samples)
        db.flush()
        attempts = [
            Attempt(**attempt.model_dump(exclude={"id", "sample_id"}), sample_id=copy.id)
            for copy in samples
        ]
        db.add_all(attempts)
        db.flush()
        db.add_all(
            LearnedCheck(
                user_id=user_id,
                attempt_id=copy.id,
                sample_id=copy.sample_id,
                threshold_before=0.5,
                threshold_after=0.5,
            )
            for copy in attempts
        )
        identity_service.set_learning_enabled(db, user_id, True)

    return client


REQUESTS: dict[str, Callable[..., Response]] = {
    "json export": lambda client: client.get("/api/export.json"),
    "csv export": lambda client: client.get("/api/export.csv"),
    "trend": lambda client: client.get("/api/trend"),
    "check": lambda client: submit_someone_else(client, 51),
    "adaptive state": lambda client: client.get("/api/adaptive"),
    "replay": lambda client: client.post("/api/lab/replay", json={}),
    "learning replay": lambda client: client.post(
        "/api/lab/replay", json={"learn_from_verified": True}
    ),
}


@pytest.mark.parametrize("request_name", REQUESTS)
def test_history_is_read_in_small_groups(client_with_history, request_name):
    tracemalloc.start()
    try:
        response = REQUESTS[request_name](client_with_history)
        _, peak = tracemalloc.get_traced_memory()
    finally:
        tracemalloc.stop()

    assert response.status_code == 200
    assert peak - len(response.content) * 3 < MEMORY_LIMIT
