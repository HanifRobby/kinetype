import pytest
from conftest import RHYTHM_MS, register_and_enroll, submission_for
from sqlmodel import Session

from kinetype.modules.adaptive import service as adaptive_service
from kinetype.modules.enrollment import service as enrollment_service
from kinetype.modules.identity import service as identity_service
from kinetype.modules.keystrokes.events import KeyEvent
from kinetype.modules.keystrokes.features import extract_digraphs
from kinetype.modules.keystrokes.verifier import (
    ADAPTIVE_WINDOW_SIZE,
    DEFAULT_VERIFIER_SETTINGS,
    compute_threshold,
    profile_window,
    score_attempt,
)

USER_ID = 1
CHECKS = 30
RHYTHM_FACTORS = [1 + step / 50 for step in range(50)]


def stored_threshold(client) -> float:
    with Session(client.app.state.engine) as db:
        return identity_service.get_user(db, USER_ID).threshold


def enrollment_threshold(client) -> float:
    with Session(client.app.state.engine) as db:
        return compute_threshold(enrollment_service.enrollment_digraphs(db, USER_ID))


def score_of(profile, submission: dict) -> float:
    events = [KeyEvent.model_validate(event) for event in submission["events"]]
    digraphs = extract_digraphs(events, DEFAULT_VERIFIER_SETTINGS.outlier_gap_ms)
    return score_attempt(digraphs, profile).score


def pass_only_just(client, seed: int) -> dict:
    challenge = client.get("/api/challenge").json()
    with Session(client.app.state.engine) as db:
        profile = adaptive_service.active_profile(db, USER_ID)

    threshold = stored_threshold(client)
    candidates = [submission_for(challenge, seed, RHYTHM_MS * factor) for factor in RHYTHM_FACTORS]
    passing = [candidate for candidate in candidates if score_of(profile, candidate) >= threshold]
    submission = min(passing, key=lambda candidate: score_of(profile, candidate))
    outcome = client.post("/api/challenge", json=submission).json()
    assert outcome["status"] == "verified"
    return outcome


def enroll_with_learning(client) -> None:
    register_and_enroll(client)
    client.patch("/api/adaptive/setting", json={"learn_from_verified": True})


def test_checks_that_pass_only_just_never_lower_the_threshold(client):
    enroll_with_learning(client)
    floor = enrollment_threshold(client)

    thresholds = []
    for seed in range(CHECKS):
        pass_only_just(client, 500 + seed)
        thresholds.append(stored_threshold(client))

    assert min(thresholds) >= floor


def test_the_enrollment_samples_always_stay_in_the_profile(client):
    enroll_with_learning(client)

    for seed in range(ADAPTIVE_WINDOW_SIZE):
        challenge = client.get("/api/challenge").json()
        client.post("/api/challenge", json=submission_for(challenge, 600 + seed))

    with Session(client.app.state.engine) as db:
        enrollment = enrollment_service.enrollment_digraphs(db, USER_ID)
        active = adaptive_service.active_digraphs(db, USER_ID)

    assert len(active) == ADAPTIVE_WINDOW_SIZE
    assert active[: len(enrollment)] == enrollment


@pytest.mark.parametrize(
    ("learned", "window"),
    [
        ([], [1, 2]),
        ([3], [1, 2, 3]),
        ([3, 4, 5, 6], [1, 2, 5, 6]),
    ],
)
def test_window_keeps_enrollment_and_the_newest_learned(learned, window):
    assert profile_window([1, 2], learned, window_size=4) == window


def test_window_without_room_for_learned_checks_is_only_enrollment():
    assert profile_window([1, 2], [3, 4], window_size=2) == [1, 2]


def lower_the_threshold(client) -> None:
    with Session(client.app.state.engine) as db:
        identity_service.set_threshold(db, USER_ID, 0.1)


def test_next_learned_check_repairs_a_threshold_that_is_too_low(client):
    enroll_with_learning(client)
    lower_the_threshold(client)

    pass_only_just(client, 700)

    assert stored_threshold(client) >= enrollment_threshold(client)


@pytest.mark.parametrize("enabled", [True, False])
def test_changing_the_setting_repairs_a_threshold_that_is_too_low(client, enabled):
    enroll_with_learning(client)
    lower_the_threshold(client)
    pass_only_just(client, 710)
    lower_the_threshold(client)

    client.patch("/api/adaptive/setting", json={"learn_from_verified": enabled})

    assert stored_threshold(client) >= enrollment_threshold(client)


def test_lab_replay_shows_the_threshold_of_the_app(client):
    enroll_with_learning(client)
    for seed in range(8):
        pass_only_just(client, 800 + seed)

    defaults = client.get("/api/lab/defaults").json()["parameters"]
    replay = client.post("/api/lab/replay", json=defaults | {"learn_from_verified": True}).json()

    assert replay["adaptive"]["final_threshold"] == stored_threshold(client)
    assert replay["threshold"]["value"] == stored_threshold(client)
    assert [step["threshold_after"] for step in replay["adaptive"]["steps"]] == [
        change["threshold_after"]
        for change in reversed(client.get("/api/adaptive").json()["changes"])
    ]
