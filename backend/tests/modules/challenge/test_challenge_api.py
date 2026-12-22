from collections import Counter

import pytest
from conftest import (
    RHYTHM_MS,
    enroll_one,
    register_and_enroll,
    register_and_login,
    submission_for,
)
from fastapi.testclient import TestClient
from sqlmodel import Session
from typing_factory import typed_events_for

from kinetype.modules.challenge import service as challenge_service
from kinetype.modules.check_limits import service as check_limits_service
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


def post_new_challenge(client, seed: int, rhythm_ms: float = RHYTHM_MS) -> dict:
    challenge = client.get("/api/challenge").json()
    return client.post("/api/challenge", json=submission_for(challenge, seed, rhythm_ms)).json()


def test_challenge_sentence_is_not_an_enrollment_sentence(client):
    enroll_and_login_again(client)
    with Session(client.app.state.engine) as db:
        enrollment_ids = samples_service.sentence_ids_used(db, USER_ID, "enroll")

    challenge = client.get("/api/challenge").json()

    assert challenge["sentence_id"] not in enrollment_ids
    assert challenge["max_typos"] == max_typos_for(challenge["text"], TYPO_RATIO)
    assert challenge["attempts_left"] == check_limits_service.MAX_TRIES


def test_same_rhythm_is_verified(client):
    enroll_and_login_again(client)
    challenge = client.get("/api/challenge").json()

    response = client.post("/api/challenge", json=submission_for(challenge, 100))

    assert response.status_code == 200
    outcome = response.json()
    assert outcome["status"] == "verified"
    assert outcome["attempts_left"] == check_limits_service.MAX_TRIES
    result = outcome["result"]
    assert result["accepted"] is True
    assert result["label"] == "owner"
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
    assert outcome["attempts_left"] == check_limits_service.MAX_TRIES - 1
    assert outcome["result"]["accepted"] is False
    assert outcome["result"]["score"] < outcome["result"]["threshold"]
    assert client.get("/api/session").json()["stage"] == "password_ok"
    assert client.get("/api/challenge").json()["attempts_left"] == 2


def test_third_rejection_locks_out_and_clears_session(client):
    enroll_and_login_again(client)
    outcomes = [
        post_new_challenge(client, seed, 2 * RHYTHM_MS)
        for seed in range(check_limits_service.MAX_TRIES)
    ]
    challenge = client.get("/api/challenge")

    assert [outcome["status"] for outcome in outcomes] == ["rejected", "rejected", "locked_out"]
    assert [outcome["attempts_left"] for outcome in outcomes] == [2, 1, 0]
    assert outcomes[-1]["result"]["accepted"] is False
    assert client.get("/api/session").json()["stage"] == "anonymous"
    assert challenge.status_code == 401
    assert len(stored_attempts(client)) == 3


def sign_in_again(client) -> None:
    client.post("/api/login", json={"username": "nadia", "password": "correct horse"})


def test_new_sign_in_keeps_the_failed_count(client):
    enroll_and_login_again(client)
    post_new_challenge(client, 1, 2 * RHYTHM_MS)
    post_new_challenge(client, 2, 2 * RHYTHM_MS)

    client.post("/api/logout")
    sign_in_again(client)
    outcome = post_new_challenge(client, 3, 2 * RHYTHM_MS)

    assert outcome["status"] == "locked_out"
    assert outcome["wait_seconds"] == 60


def test_after_lock_out_the_challenge_shows_the_wait_and_refuses_checks(client):
    enroll_and_login_again(client)
    for seed in range(check_limits_service.MAX_TRIES):
        post_new_challenge(client, seed, 2 * RHYTHM_MS)

    sign_in_again(client)
    challenge = client.get("/api/challenge").json()
    refused = client.post("/api/challenge", json=submission_for(challenge, 9))

    assert challenge["attempts_left"] == 0
    assert 0 < challenge["wait_seconds"] <= 60
    assert refused.status_code == 429
    assert refused.json()["detail"] == "Checks are paused for this account. Try again later."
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
        "attempts_left": check_limits_service.MAX_TRIES,
        "wait_seconds": 0,
        "attempt_id": None,
        "result": None,
    }
    assert challenge_samples(client) == []
    assert client.get("/api/challenge").json()["attempts_left"] == 3


def post_too_little_data(client) -> dict:
    challenge = client.get("/api/challenge").json()
    submission = {
        "sentence_id": challenge["sentence_id"],
        "typed_text": challenge["text"],
        "events": paused_events(challenge["text"]),
    }
    return client.post("/api/challenge", json=submission).json()


def test_not_enough_data_counts_as_attempt_and_is_not_stored(client):
    enroll_and_login_again(client)

    outcome = post_too_little_data(client)

    assert outcome == {
        "status": "not_enough_data",
        "attempts_left": check_limits_service.MAX_TRIES - 1,
        "wait_seconds": 0,
        "attempt_id": None,
        "result": None,
    }
    assert challenge_samples(client) == []
    assert stored_attempts(client) == []
    assert client.get("/api/challenge").json()["attempts_left"] == 2


def test_third_not_enough_data_locks_out(client):
    enroll_and_login_again(client)
    post_too_little_data(client)
    post_too_little_data(client)

    outcome = post_too_little_data(client)

    assert outcome == {
        "status": "locked_out",
        "attempts_left": 0,
        "wait_seconds": 60,
        "attempt_id": None,
        "result": None,
    }
    assert client.get("/api/session").json()["stage"] == "anonymous"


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
    first = post_new_challenge(client, 1, 2 * RHYTHM_MS)
    second = post_new_challenge(client, 2)

    with Session(client.app.state.engine) as db:
        attempts = challenge_service.list_attempts(db, USER_ID)
        found = challenge_service.get_attempt(db, USER_ID, attempts[0].id)
        assert [attempt.id for attempt in attempts] == [
            second["result"]["id"],
            first["result"]["id"],
        ]
        assert challenge_service.to_result(found).model_dump(mode="json") == (second["result"])
        assert challenge_service.get_attempt(db, USER_ID + 1, attempts[0].id) is None
        assert challenge_service.get_attempt(db, USER_ID, 999) is None


def test_verified_challenge_resets_failed_attempts(client):
    enroll_and_login_again(client)
    post_new_challenge(client, 1, 2 * RHYTHM_MS)
    post_new_challenge(client, 2, 2 * RHYTHM_MS)

    verified = post_new_challenge(client, 3)
    rejected = post_new_challenge(client, 4, 2 * RHYTHM_MS)

    assert verified["status"] == "verified"
    assert verified["attempts_left"] == check_limits_service.MAX_TRIES
    assert rejected["status"] == "rejected"
    assert rejected["attempts_left"] == check_limits_service.MAX_TRIES - 1


def test_stored_outcome_cannot_be_submitted_twice(client):
    enroll_and_login_again(client)
    for rhythm_ms in (RHYTHM_MS, 2 * RHYTHM_MS):
        challenge = client.get("/api/challenge").json()
        submission = submission_for(challenge, 5, rhythm_ms)

        assert client.post("/api/challenge", json=submission).status_code == 200
        assert client.post("/api/challenge", json=submission).status_code == 400


def test_not_enough_data_cannot_be_submitted_twice(client):
    enroll_and_login_again(client)
    challenge = client.get("/api/challenge").json()
    submission = {
        "sentence_id": challenge["sentence_id"],
        "typed_text": challenge["text"],
        "events": paused_events(challenge["text"]),
    }

    assert client.post("/api/challenge", json=submission).json()["status"] == "not_enough_data"
    assert client.post("/api/challenge", json=submission).status_code == 400


def test_too_many_typos_keeps_sentence_for_retyping(client):
    enroll_and_login_again(client)
    challenge = client.get("/api/challenge").json()
    mistyped = submission_for(challenge, 6)
    mistyped["typed_text"] = "x" * len(challenge["text"])

    first = client.post("/api/challenge", json=mistyped).json()
    retyped = client.post("/api/challenge", json=submission_for(challenge, 6)).json()

    assert first["status"] == "too_many_typos"
    assert retyped["status"] == "verified"


def stored_events(client, purpose: str) -> list[tuple[str, list[dict]]]:
    with Session(client.app.state.engine) as db:
        return [
            (sample.typed_text, sample.events)
            for sample in samples_service.samples_of(db, USER_ID, purpose)
        ]


def challenge_not_covered_by(client, typed: str) -> dict:
    while True:
        challenge = client.get("/api/challenge").json()
        missing = Counter(challenge["text"]) - Counter(typed)
        allowance = max_typos_for(challenge["text"], TYPO_RATIO)
        if len(challenge["text"]) <= len(typed) and missing.total() > allowance:
            return challenge


def challenge_for_sentence(client, sentence_id: int) -> dict:
    while True:
        challenge = client.get("/api/challenge").json()
        if challenge["sentence_id"] == sentence_id:
            return challenge


def test_events_typed_for_another_sentence_are_refused(client):
    enroll_and_login_again(client)
    typed, _ = max(stored_events(client, "enroll"), key=lambda sample: len(sample[0]))
    events = typed_events_for(typed, RHYTHM_MS, 999)
    challenge = challenge_not_covered_by(client, typed)
    submission = {
        "sentence_id": challenge["sentence_id"],
        "typed_text": challenge["text"],
        "events": events,
    }

    response = client.post("/api/challenge", json=submission)

    assert response.status_code == 422
    assert response.json()["detail"] == "The key presses do not match the typed text."
    assert challenge_samples(client) == []


def test_timings_already_stored_are_refused(client):
    enroll_and_login_again(client)
    first = client.get("/api/challenge").json()
    submission = submission_for(first, 100)
    assert client.post("/api/challenge", json=submission).json()["status"] == "verified"

    client.post("/api/login", json={"username": "nadia", "password": "correct horse"})
    challenge_for_sentence(client, first["sentence_id"])
    response = client.post("/api/challenge", json=submission)

    assert response.status_code == 422
    assert response.json()["detail"] == "These key timings were already sent."
    assert len(challenge_samples(client)) == 1


def test_stored_timings_with_an_extra_key_are_refused(client):
    enroll_and_login_again(client)
    first = client.get("/api/challenge").json()
    submission = submission_for(first, 100)
    assert client.post("/api/challenge", json=submission).json()["status"] == "verified"

    extra_key = {"code": "ShiftLeft", "key": "Shift", "down": 0.0, "up": 0.0}
    replay = submission | {"events": [extra_key, *submission["events"]]}
    client.post("/api/login", json={"username": "nadia", "password": "correct horse"})
    challenge_for_sentence(client, first["sentence_id"])
    response = client.post("/api/challenge", json=replay)

    assert response.status_code == 422
    assert response.json()["detail"] == "These key timings were already sent."


def owner_events_for_another_sentence(client) -> tuple[str, list[dict]]:
    typed, _ = max(stored_events(client, "enroll"), key=lambda sample: len(sample[0]))
    return typed, typed_events_for(typed, RHYTHM_MS, 999)


def refused_check(client, challenge: dict, events: list[dict]) -> str:
    response = client.post(
        "/api/challenge",
        json={
            "sentence_id": challenge["sentence_id"],
            "typed_text": challenge["text"],
            "events": events,
        },
    )
    assert response.status_code == 422, response.json()
    return response.json()["detail"]


@pytest.mark.parametrize("composing_key", ["Dead", "Process", "Unidentified"])
def test_composing_keys_typed_for_another_sentence_are_refused(client, composing_key):
    enroll_and_login_again(client)
    typed, events = owner_events_for_another_sentence(client)
    challenge = challenge_not_covered_by(client, typed)

    detail = refused_check(client, challenge, [event | {"key": composing_key} for event in events])

    assert detail == "The key presses do not match the typed text."


def test_key_names_that_do_not_belong_to_their_physical_keys_are_refused(client):
    enroll_and_login_again(client)
    typed, events = owner_events_for_another_sentence(client)
    challenge = challenge_not_covered_by(client, typed)
    names = challenge["text"].ljust(len(events))

    detail = refused_check(
        client,
        challenge,
        [event | {"key": name} for event, name in zip(events, names, strict=True)],
    )

    assert detail == "The key presses do not match the typed text."


def test_stored_timings_with_many_unscored_keys_are_refused(client):
    enroll_and_login_again(client)
    first = client.get("/api/challenge").json()
    submission = submission_for(first, 100)
    assert client.post("/api/challenge", json=submission).json()["status"] == "verified"

    client.post("/api/login", json={"username": "nadia", "password": "correct horse"})
    challenge_for_sentence(client, first["sentence_id"])
    last_down = submission["events"][-1]["down"]
    shifts = [
        {
            "code": "ShiftLeft",
            "key": "Shift",
            "down": last_down + 7 * index,
            "up": last_down + 57 + 8 * index,
        }
        for index in range(1, len(submission["events"]) + 5)
    ]

    detail = refused_check(client, first, submission["events"] + shifts)

    assert detail == "These key timings were already sent."


def test_refused_key_presses_do_not_use_a_try(client):
    enroll_and_login_again(client)
    typed, _ = max(stored_events(client, "enroll"), key=lambda sample: len(sample[0]))
    challenge = challenge_not_covered_by(client, typed)
    submission = {
        "sentence_id": challenge["sentence_id"],
        "typed_text": challenge["text"],
        "events": typed_events_for(typed, RHYTHM_MS, 999),
    }

    assert client.post("/api/challenge", json=submission).status_code == 422
    assert client.get("/api/challenge").json()["attempts_left"] == check_limits_service.MAX_TRIES


def test_during_a_wait_every_check_gets_the_same_answer(client):
    enroll_and_login_again(client)
    for seed in range(check_limits_service.MAX_TRIES):
        post_new_challenge(client, seed, 2 * RHYTHM_MS)

    sign_in_again(client)
    challenge = client.get("/api/challenge").json()
    typed, events = stored_events(client, "challenge")[0]
    submissions = [
        submission_for(challenge, 9),
        {**submission_for(challenge, 9), "typed_text": "x" * len(challenge["text"])},
        {**submission_for(challenge, 9), "events": []},
        {"sentence_id": challenge["sentence_id"], "typed_text": typed, "events": events},
    ]
    answers = [client.post("/api/challenge", json=submission) for submission in submissions]

    assert {answer.status_code for answer in answers} == {429}
    assert len({answer.text for answer in answers}) == 1


def test_profile_reset_and_new_enrollment_keep_the_failed_count(client):
    register_and_enroll(client)
    other_browser = TestClient(client.app)
    other_browser.post("/api/login", json={"username": "nadia", "password": "correct horse"})
    for seed in range(2):
        post_new_challenge(other_browser, seed, 2 * RHYTHM_MS)

    assert client.delete("/api/enroll").status_code == 204
    for seed in range(20, 25):
        enroll_one(client, seed)

    assert client.get("/api/challenge").json()["attempts_left"] == 1


def test_people_without_the_password_cannot_cause_a_wait(client):
    enroll_and_login_again(client)
    stranger = TestClient(client.app)
    for _ in range(check_limits_service.MAX_TRIES + 1):
        stranger.post("/api/login", json={"username": "nadia", "password": "wrong password"})
        stranger.post("/api/challenge", json={"sentence_id": 1, "typed_text": "", "events": []})

    challenge = client.get("/api/challenge").json()
    assert (challenge["attempts_left"], challenge["wait_seconds"]) == (3, 0)
