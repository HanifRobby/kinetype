from conftest import RHYTHM_MS, register_and_enroll, register_and_login, submission_for
from sqlmodel import Session

from kinetype.modules.check_limits import service as check_limits_service
from kinetype.modules.enrollment import service as enrollment_service
from kinetype.modules.identity import service as identity_service
from kinetype.modules.keystrokes.verifier import build_profile

USER_ID = 1


def try_once(client, seed: int, rhythm_ms: float = RHYTHM_MS) -> dict:
    sentence = client.get("/api/someone-else").json()
    response = client.post("/api/someone-else", json=submission_for(sentence, seed, rhythm_ms))
    assert response.status_code == 200
    return response.json()


def owner_state(client) -> tuple:
    with Session(client.app.state.engine) as db:
        user = identity_service.get_user(db, USER_ID)
        return user.threshold, build_profile(enrollment_service.enrollment_digraphs(db, USER_ID))


def test_sentence_gives_no_attempt_count(client):
    register_and_enroll(client)

    sentence = client.get("/api/someone-else").json()

    assert set(sentence) == {"sentence_id", "text", "max_typos"}


def test_attempts_are_labelled_and_never_lock_out_or_change_the_owner(client):
    register_and_enroll(client)
    before = owner_state(client)

    outcomes = [
        try_once(client, seed, 2 * RHYTHM_MS) for seed in range(check_limits_service.MAX_TRIES + 1)
    ]

    assert [outcome["status"] for outcome in outcomes] == ["rejected"] * 4
    assert {outcome["result"]["label"] for outcome in outcomes} == {"someone_else"}
    assert client.get("/api/session").json()["stage"] == "verified"
    assert owner_state(client) == before
    assert [attempt["label"] for attempt in client.get("/api/attempts").json()] == [
        "someone_else"
    ] * 4
    assert client.get("/api/me").json()["week_checks"] == 0


def test_accepted_attempt_is_reported_as_accepted(client):
    register_and_enroll(client)

    outcome = try_once(client, 7)

    assert outcome["status"] == "accepted"
    assert outcome["result"]["accepted"] is True


def test_owner_challenge_sentence_stays_issued(client):
    register_and_enroll(client)
    challenge = client.get("/api/challenge").json()

    try_once(client, 3)
    owner = client.post("/api/challenge", json=submission_for(challenge, 4))

    assert owner.status_code == 200
    assert owner.json()["result"]["label"] == "owner"


def test_too_many_typos_keeps_the_sentence(client):
    register_and_enroll(client)
    sentence = client.get("/api/someone-else").json()
    mistyped = submission_for(sentence, 5)
    mistyped["typed_text"] = "x" * len(sentence["text"])

    first = client.post("/api/someone-else", json=mistyped).json()
    retyped = client.post("/api/someone-else", json=submission_for(sentence, 5)).json()

    assert first == {"status": "too_many_typos", "result": None}
    assert retyped["status"] == "accepted"
    assert client.post("/api/someone-else", json=submission_for(sentence, 5)).status_code == 400


def test_someone_else_requires_a_verified_owner(client):
    assert client.get("/api/someone-else").status_code == 401

    register_and_login(client)

    assert client.get("/api/someone-else").status_code == 401
    response = client.post(
        "/api/someone-else", json={"sentence_id": 1, "typed_text": "", "events": []}
    )
    assert response.status_code == 401
