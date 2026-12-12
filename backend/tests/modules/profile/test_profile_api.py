from datetime import timedelta

from conftest import RHYTHM_MS, enroll_one, register_and_login, submission_for
from sqlalchemy import event, text
from sqlmodel import Session

from kinetype.database import utc_now
from kinetype.modules.challenge import service as challenge_service
from kinetype.modules.challenge.models import Attempt
from kinetype.modules.challenge.schemas import AttemptCounts
from kinetype.modules.enrollment import service as enrollment_service
from kinetype.modules.identity import service as identity_service
from kinetype.modules.keystrokes.verifier import DEFAULT_VERIFIER_SETTINGS
from kinetype.modules.profile.service import RECENT_WINDOW
from kinetype.modules.samples import service as samples_service
from kinetype.modules.sentences import service as sentences_service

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
    user_id = user_id_of(client)
    with Session(client.app.state.engine) as db:
        user = identity_service.get_user(db, user_id)
        profile_pairs = len(enrollment_service.load_profile(db, user_id))
        enrolled_at = samples_service.enrollment_samples(db, user_id)[-1].created_at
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


def user_id_of(client, username: str = "nadia") -> int:
    with Session(client.app.state.engine) as db:
        user = identity_service.find_user_by_username(db, username)

    assert user is not None
    return user.id


def add_attempts(client, user_id: int, count: int, *, accepted: bool, age: timedelta) -> None:
    with Session(client.app.state.engine) as db:
        sentence = sentences_service.pick_sentence(db, excluded_ids=set())
        for _ in range(count):
            sample = samples_service.save_sample(
                db, user_id, sentence.id, "challenge", sentence.text, []
            )
            db.add(
                Attempt(
                    user_id=user_id,
                    sample_id=sample.id,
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
    user_id = user_id_of(client)
    add_attempts(client, user_id, 15, accepted=True, age=timedelta(hours=1))
    add_attempts(client, user_id, 10, accepted=True, age=timedelta(days=30))

    summary = client.get("/api/me").json()

    assert len(client.get("/api/attempts").json()) == 20
    assert summary["attempts_total"] == 27
    assert summary["week_checks"] == 17
    assert summary["week_verified"] == 16


def test_attempt_counts_come_from_one_query(client):
    enroll_and_verify(client)
    user_id = user_id_of(client)
    add_attempts(client, user_id, 3, accepted=False, age=timedelta(hours=1))
    add_attempts(client, user_id, 2, accepted=True, age=timedelta(days=30))
    statements = []

    def record_statement(connection, cursor, statement, parameters, context, executemany):
        statements.append(statement)

    engine = client.app.state.engine
    event.listen(engine, "before_cursor_execute", record_statement)
    try:
        with Session(engine) as db:
            counts = challenge_service.attempt_counts(db, user_id, since=utc_now() - RECENT_WINDOW)
    finally:
        event.remove(engine, "before_cursor_execute", record_statement)

    assert counts == AttemptCounts(total=7, recent=5, recent_accepted=1)
    assert len(statements) == 1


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
