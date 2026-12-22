from datetime import UTC, datetime, timedelta

from conftest import enroll_and_verify, register_and_login, user_id_of
from sqlalchemy import event
from sqlmodel import Session

from kinetype.database import utc_now
from kinetype.modules.challenge import service as challenge_service
from kinetype.modules.challenge.models import Attempt
from kinetype.modules.challenge.schemas import AttemptCounts
from kinetype.modules.enrollment import service as enrollment_service
from kinetype.modules.identity import service as identity_service
from kinetype.modules.keystrokes.verifier import build_profile
from kinetype.modules.profile.service import RECENT_WINDOW
from kinetype.modules.samples import service as samples_service
from kinetype.modules.sentences import service as sentences_service


def test_me_reports_threshold_and_profile_pairs(client):
    enroll_and_verify(client)

    response = client.get("/api/me")

    assert response.status_code == 200
    user_id = user_id_of(client)
    with Session(client.app.state.engine) as db:
        user = identity_service.get_user(db, user_id)
        profile_pairs = len(build_profile(enrollment_service.enrollment_digraphs(db, user_id)))
        enrolled_at = samples_service.enrollment_samples(db, user_id)[-1].created_at
    assert response.json() == {
        "username": "nadia",
        "threshold": user.threshold,
        "profile_pairs": profile_pairs,
        "enrolled_at": enrolled_at.isoformat().replace("+00:00", "Z"),
        "attempts_total": 2,
        "week_checks": 2,
        "week_verified": 1,
        "history_limit": challenge_service.HISTORY_LIMIT,
    }
    assert profile_pairs > 0


def add_attempts(
    client, user_id: int, count: int, *, accepted: bool, age: timedelta, label: str = "owner"
) -> None:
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
                    label=label,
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


def test_week_stats_count_only_the_owners_checks(client):
    enroll_and_verify(client)
    user_id = user_id_of(client)
    add_attempts(client, user_id, 4, accepted=True, age=timedelta(hours=1), label="someone_else")

    summary = client.get("/api/me").json()
    labels = [attempt["label"] for attempt in client.get("/api/attempts").json()]

    assert summary["attempts_total"] == 6
    assert summary["week_checks"] == 2
    assert summary["week_verified"] == 1
    assert labels == ["owner"] * 2 + ["someone_else"] * 4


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
        {key: result[key] for key in ("id", "created_at", "score", "accepted", "label")}
        | {"tags": []}
        for result in (verified, rejected)
    ]

    detail = client.get(f"/api/attempts/{verified['id']}")

    assert detail.status_code == 200
    assert detail.json() == verified


def set_attempt_time(client, attempt_id: int, created_at: datetime) -> None:
    with Session(client.app.state.engine) as db:
        attempt = db.get(Attempt, attempt_id)
        assert attempt is not None
        attempt.created_at = created_at
        db.commit()


def attempt_ids(client) -> list[int]:
    return [attempt["id"] for attempt in client.get("/api/attempts").json()]


def test_attempts_order_by_time_then_id(client):
    rejected, verified = enroll_and_verify(client)
    first_time = datetime(2026, 1, 1, 10, tzinfo=UTC)

    set_attempt_time(client, rejected["id"], first_time)
    set_attempt_time(client, verified["id"], first_time)

    assert attempt_ids(client) == [verified["id"], rejected["id"]]

    set_attempt_time(client, rejected["id"], first_time + timedelta(days=1))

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


def test_trend_holds_only_the_latest_checks_up_to_the_history_limit(client, monkeypatch):
    _, verified = enroll_and_verify(client)
    monkeypatch.setattr(challenge_service, "HISTORY_LIMIT", 1)

    trend = client.get("/api/trend").json()
    me = client.get("/api/me").json()

    assert [point["id"] for point in trend] == [verified["id"]]
    assert me["history_limit"] == 1
    assert me["attempts_total"] == 2
