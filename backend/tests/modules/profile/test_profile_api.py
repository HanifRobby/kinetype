from datetime import timedelta

from conftest import RHYTHM_MS, enroll_one, register_and_login, submission_for
from sqlalchemy import text
from sqlmodel import Session

from kinetype.database import utc_now
from kinetype.modules.challenge.models import Attempt
from kinetype.modules.enrollment import service as enrollment_service
from kinetype.modules.identity import service as identity_service
from kinetype.modules.keystrokes.verifier import DEFAULT_VERIFIER_SETTINGS
from kinetype.modules.samples import service as samples_service

PASSWORD = "correct horse"


def enroll_and_verify(client, username: str = "nadia") -> list[dict]:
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


def test_me_reports_threshold_and_profile_pairs(client):
    enroll_and_verify(client)

    response = client.get("/api/me")

    assert response.status_code == 200
    with Session(client.app.state.engine) as db:
        user = identity_service.get_user(db, 1)
        profile_pairs = len(enrollment_service.load_profile(db, 1))
        enrolled_at = samples_service.enrollment_samples(db, 1)[-1].created_at
    assert response.json() == {
        "username": "nadia",
        "threshold": user.threshold,
        "profile_pairs": profile_pairs,
        "enrolled_at": enrolled_at.isoformat().replace("+00:00", "Z"),
        "attempts_total": 2,
        "week_checks": 2,
        "week_verified": 1,
    }
    assert profile_pairs > 0


def add_attempts(client, count: int, *, accepted: bool, age: timedelta) -> None:
    with Session(client.app.state.engine) as db:
        first_sample_id = 1000 + db.exec(text("SELECT COUNT(*) FROM attempts")).one()[0]
        for offset in range(count):
            db.add(
                Attempt(
                    user_id=1,
                    sample_id=first_sample_id + offset,
                    score=0.5,
                    threshold=0.4,
                    accepted=accepted,
                    details={},
                    created_at=utc_now() - age,
                )
            )
        db.commit()


def test_me_counts_all_attempts_not_only_the_listed_ones(client):
    enroll_and_verify(client)
    add_attempts(client, 15, accepted=True, age=timedelta(hours=1))
    add_attempts(client, 10, accepted=True, age=timedelta(days=30))

    summary = client.get("/api/me").json()

    assert len(client.get("/api/attempts").json()) == 20
    assert summary["attempts_total"] == 27
    assert summary["week_checks"] == 17
    assert summary["week_verified"] == 16


def test_attempts_are_newest_first(client):
    rejected, verified = enroll_and_verify(client)

    response = client.get("/api/attempts")

    assert response.status_code == 200
    assert response.json() == [
        {key: result[key] for key in ("id", "created_at", "score", "accepted")}
        for result in (verified, rejected)
    ]

    detail = client.get(f"/api/attempts/{verified['id']}")

    assert detail.status_code == 200
    assert detail.json() == verified


def set_attempt_time(client, attempt_id: int, created_at: str) -> None:
    with Session(client.app.state.engine) as db:
        db.exec(
            text("UPDATE attempts SET created_at = :created_at WHERE id = :id").bindparams(
                created_at=created_at, id=attempt_id
            )
        )
        db.commit()


def attempt_ids(client) -> list[int]:
    return [attempt["id"] for attempt in client.get("/api/attempts").json()]


def test_attempts_order_by_time_then_id(client):
    rejected, verified = enroll_and_verify(client)

    set_attempt_time(client, rejected["id"], "2026-01-01 10:00:00.000000")
    set_attempt_time(client, verified["id"], "2026-01-01 10:00:00.000000")

    assert attempt_ids(client) == [verified["id"], rejected["id"]]

    set_attempt_time(client, rejected["id"], "2026-01-02 10:00:00.000000")

    assert attempt_ids(client) == [rejected["id"], verified["id"]]


def test_attempt_of_another_user_is_404(client):
    _, nadia_attempt = enroll_and_verify(client)
    client.post("/api/logout")
    enroll_and_verify(client, "omar")

    response = client.get(f"/api/attempts/{nadia_attempt['id']}")

    assert response.status_code == 404
    assert response.json() == {"detail": "Attempt not found"}
    assert client.get("/api/attempts/999").status_code == 404


def test_profile_routes_require_verified_session(client):
    for path in ("/api/me", "/api/attempts", "/api/attempts/1"):
        assert client.get(path).status_code == 401

    register_and_login(client)

    for path in ("/api/me", "/api/attempts", "/api/attempts/1"):
        assert client.get(path).status_code == 401
