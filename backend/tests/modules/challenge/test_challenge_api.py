from conftest import RHYTHM_MS, register_and_enroll, register_and_login, submission_for
from sqlmodel import Session

from kinetype.modules.challenge import service as challenge_service
from kinetype.modules.keystrokes.typos import TYPO_RATIO, max_typos_for
from kinetype.modules.samples import service as samples_service

USER_ID = 1
PAUSE_MS = 1600.0


def enroll_and_login_again(client) -> None:
    register_and_enroll(client)
    client.post("/api/logout")
    client.post("/api/login", json={"username": "nadia", "password": "correct horse"})


def challenge_samples(client) -> list:
    with Session(client.app.state.engine) as db:
        return samples_service.samples_of(db, USER_ID, "challenge")


def stored_attempts(client) -> list:
    with Session(client.app.state.engine) as db:
        return challenge_service.list_attempts(db, USER_ID)


def paused_events(text: str) -> list[dict]:
    return [
        {"code": "KeyA", "key": character, "down": index * PAUSE_MS, "up": index * PAUSE_MS + 90}
        for index, character in enumerate(text)
    ]


def test_challenge_sentence_is_not_an_enrollment_sentence(client):
    enroll_and_login_again(client)
    with Session(client.app.state.engine) as db:
        enrollment_ids = samples_service.sentence_ids_used(db, USER_ID, "enroll")

    challenge = client.get("/api/challenge").json()

    assert challenge["sentence_id"] not in enrollment_ids
    assert challenge["max_typos"] == max_typos_for(challenge["text"], TYPO_RATIO)
    assert challenge["attempts_left"] == challenge_service.MAX_FAILED_ATTEMPTS


def test_same_rhythm_is_verified(client):
    enroll_and_login_again(client)
    challenge = client.get("/api/challenge").json()

    response = client.post("/api/challenge", json=submission_for(challenge, 100))

    assert response.status_code == 200
    outcome = response.json()
    assert outcome["status"] == "verified"
    assert outcome["attempts_left"] == challenge_service.MAX_FAILED_ATTEMPTS
    result = outcome["result"]
    assert result["accepted"] is True
    assert result["score"] >= result["threshold"]
    assert result["shared_pairs"] == len(result["pairs"])
    assert set(result["pairs"][0]) == {
        "pair_code",
        "label",
        "you_ms",
        "usual_ms",
        "spread_ms",
        "distance",
    }
    assert client.get("/api/session").json()["stage"] == "verified"
    assert len(challenge_samples(client)) == 1
    assert [attempt.id for attempt in stored_attempts(client)] == [result["id"]]


def test_different_rhythm_is_rejected_with_attempts_left(client):
    enroll_and_login_again(client)
    challenge = client.get("/api/challenge").json()

    response = client.post("/api/challenge", json=submission_for(challenge, 100, 2 * RHYTHM_MS))

    outcome = response.json()
    assert outcome["status"] == "rejected"
    assert outcome["attempts_left"] == challenge_service.MAX_FAILED_ATTEMPTS - 1
    assert outcome["result"]["accepted"] is False
    assert outcome["result"]["score"] < outcome["result"]["threshold"]
    assert client.get("/api/session").json()["stage"] == "password_ok"
    assert client.get("/api/challenge").json()["attempts_left"] == 2


def test_third_rejection_locks_out_and_clears_session(client):
    enroll_and_login_again(client)
    challenge = client.get("/api/challenge").json()

    outcomes = [
        client.post("/api/challenge", json=submission_for(challenge, seed, 2 * RHYTHM_MS)).json()
        for seed in range(challenge_service.MAX_FAILED_ATTEMPTS)
    ]

    assert [outcome["status"] for outcome in outcomes] == ["rejected", "rejected", "locked_out"]
    assert [outcome["attempts_left"] for outcome in outcomes] == [2, 1, 0]
    assert outcomes[-1]["result"]["accepted"] is False
    assert client.get("/api/session").json()["stage"] == "anonymous"
    assert client.post("/api/challenge", json=submission_for(challenge, 9)).status_code == 401
    assert len(stored_attempts(client)) == 3


def test_too_many_typos_does_not_count_as_attempt(client):
    enroll_and_login_again(client)
    challenge = client.get("/api/challenge").json()
    submission = submission_for(challenge, 100)
    submission["typed_text"] = "x" * len(challenge["text"])

    response = client.post("/api/challenge", json=submission)

    assert response.status_code == 200
    assert response.json() == {
        "status": "too_many_typos",
        "attempts_left": challenge_service.MAX_FAILED_ATTEMPTS,
        "result": None,
    }
    assert challenge_samples(client) == []
    assert client.get("/api/challenge").json()["attempts_left"] == 3


def test_not_enough_data_stores_sample_but_does_not_count(client):
    enroll_and_login_again(client)
    challenge = client.get("/api/challenge").json()
    submission = {
        "sentence_id": challenge["sentence_id"],
        "typed_text": challenge["text"],
        "events": paused_events(challenge["text"]),
    }

    response = client.post("/api/challenge", json=submission)

    assert response.json() == {
        "status": "not_enough_data",
        "attempts_left": challenge_service.MAX_FAILED_ATTEMPTS,
        "result": None,
    }
    assert len(challenge_samples(client)) == 1
    assert stored_attempts(client) == []
    assert client.get("/api/challenge").json()["attempts_left"] == 3


def test_posting_a_sentence_that_was_not_issued_is_400(client):
    enroll_and_login_again(client)
    with Session(client.app.state.engine) as db:
        enrollment_id = min(samples_service.sentence_ids_used(db, USER_ID, "enroll"))
    step = {"sentence_id": enrollment_id, "text": "the quick brown fox"}

    assert client.post("/api/challenge", json=submission_for(step, 1)).status_code == 400

    challenge = client.get("/api/challenge").json()
    step["sentence_id"] = challenge["sentence_id"] + 1000

    assert client.post("/api/challenge", json=submission_for(step, 1)).status_code == 400
    assert challenge_samples(client) == []
    assert client.get("/api/challenge").json()["attempts_left"] == 3


def test_invalid_events_are_422_and_not_stored(client):
    enroll_and_login_again(client)
    challenge = client.get("/api/challenge").json()
    submission = submission_for(challenge, 1)
    submission["events"] = submission["events"][:3]

    response = client.post("/api/challenge", json=submission)

    assert response.status_code == 422
    assert response.json()["detail"].startswith("Event count must be between")
    assert challenge_samples(client) == []


def test_challenge_before_enrollment_is_409(client):
    register_and_login(client)

    assert client.get("/api/challenge").status_code == 409
    response = client.post(
        "/api/challenge", json={"sentence_id": 1, "typed_text": "", "events": []}
    )
    assert response.status_code == 409


def test_challenge_requires_password_session(client):
    assert client.get("/api/challenge").status_code == 401


def test_attempt_lookup_is_scoped_to_owner(client):
    enroll_and_login_again(client)
    challenge = client.get("/api/challenge").json()
    first = client.post("/api/challenge", json=submission_for(challenge, 1, 2 * RHYTHM_MS))
    second = client.post("/api/challenge", json=submission_for(challenge, 2))

    with Session(client.app.state.engine) as db:
        attempts = challenge_service.list_attempts(db, USER_ID)
        found = challenge_service.get_attempt(db, USER_ID, attempts[0].id)
        assert [attempt.id for attempt in attempts] == [
            second.json()["result"]["id"],
            first.json()["result"]["id"],
        ]
        assert (
            challenge_service.to_result(found).model_dump(mode="json") == (second.json()["result"])
        )
        assert challenge_service.get_attempt(db, USER_ID + 1, attempts[0].id) is None
        assert challenge_service.get_attempt(db, USER_ID, 999) is None
