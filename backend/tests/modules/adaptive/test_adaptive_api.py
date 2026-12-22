from conftest import RHYTHM_MS, register_and_enroll, register_and_login, submission_for
from sqlmodel import Session

from kinetype.modules.adaptive import service as adaptive_service
from kinetype.modules.enrollment import service as enrollment_service
from kinetype.modules.identity import service as identity_service
from kinetype.modules.keystrokes.verifier import (
    ADAPTIVE_WINDOW_SIZE,
    DEFAULT_VERIFIER_SETTINGS,
    build_profile,
)

USER_ID = 1


def submit_check(client, seed: int, rhythm_ms: float = RHYTHM_MS) -> dict:
    challenge = client.get("/api/challenge").json()
    response = client.post("/api/challenge", json=submission_for(challenge, seed, rhythm_ms))
    assert response.status_code == 200
    return response.json()


def test_adaptive_routes_require_verified_session(client):
    assert client.get("/api/adaptive").status_code == 401
    assert (
        client.patch("/api/adaptive/setting", json={"learn_from_verified": True}).status_code == 401
    )
    assert client.post("/api/adaptive/reset").status_code == 401

    register_and_login(client)

    assert client.get("/api/adaptive").status_code == 401
    assert (
        client.patch("/api/adaptive/setting", json={"learn_from_verified": True}).status_code == 401
    )
    assert client.post("/api/adaptive/reset").status_code == 401


def test_setting_off_keeps_identical_scores_and_threshold(client):
    register_and_enroll(client)
    with Session(client.app.state.engine) as db:
        initial_threshold = identity_service.get_user(db, USER_ID).threshold
        initial_profile = build_profile(enrollment_service.enrollment_digraphs(db, USER_ID))

    state = client.get("/api/adaptive").json()
    assert state["learn_from_verified"] is False
    assert state["learned_count"] == 0
    assert state["changes"] == []

    first = submit_check(client, 10)
    second = submit_check(client, 11)

    assert first["status"] == "verified"
    assert second["status"] == "verified"
    assert client.get("/api/adaptive").json()["changes"] == []
    with Session(client.app.state.engine) as db:
        assert identity_service.get_user(db, USER_ID).threshold == initial_threshold
        assert adaptive_service.active_profile(db, USER_ID) == initial_profile


def test_learning_on_adds_verified_checks_and_skips_rejected_checks(client):
    register_and_enroll(client)
    with Session(client.app.state.engine) as db:
        initial_threshold = identity_service.get_user(db, USER_ID).threshold

    updated = client.patch("/api/adaptive/setting", json={"learn_from_verified": True}).json()
    assert updated["learn_from_verified"] is True

    rejected = submit_check(client, 20, 2 * RHYTHM_MS)
    assert rejected["status"] == "rejected"
    assert client.get("/api/adaptive").json()["learned_count"] == 0

    verified = submit_check(client, 21, RHYTHM_MS)
    assert verified["status"] == "verified"

    state = client.get("/api/adaptive").json()
    assert state["learned_count"] == 1
    assert state["active_count"] == DEFAULT_VERIFIER_SETTINGS.enrollment_samples + 1
    assert len(state["changes"]) == 1
    change = state["changes"][0]
    assert change["attempt_id"] == verified["result"]["id"]
    assert change["threshold_before"] == initial_threshold
    assert change["threshold_after"] == state["current_threshold"]
    assert change["sentence"]


def test_sliding_window_keeps_n_samples(client):
    register_and_enroll(client)
    client.patch("/api/adaptive/setting", json={"learn_from_verified": True})

    total_checks = ADAPTIVE_WINDOW_SIZE + 2
    for offset in range(total_checks):
        outcome = submit_check(client, 100 + offset, RHYTHM_MS)
        assert outcome["status"] == "verified"

    state = client.get("/api/adaptive").json()
    assert state["learned_count"] == total_checks
    assert state["active_count"] == ADAPTIVE_WINDOW_SIZE
    assert len(state["changes"]) == total_checks
    with Session(client.app.state.engine) as db:
        assert len(adaptive_service.active_digraphs(db, USER_ID)) == ADAPTIVE_WINDOW_SIZE


def test_reset_restores_enrollment_only_profile_and_threshold(client):
    register_and_enroll(client)
    with Session(client.app.state.engine) as db:
        enrollment_threshold = identity_service.get_user(db, USER_ID).threshold
        enrollment_profile = build_profile(enrollment_service.enrollment_digraphs(db, USER_ID))

    client.patch("/api/adaptive/setting", json={"learn_from_verified": True})
    submit_check(client, 30, RHYTHM_MS)
    submit_check(client, 31, RHYTHM_MS)

    reset_state = client.post("/api/adaptive/reset").json()

    assert reset_state["learn_from_verified"] is True
    assert reset_state["learned_count"] == 0
    assert reset_state["active_count"] == DEFAULT_VERIFIER_SETTINGS.enrollment_samples
    assert reset_state["current_threshold"] == enrollment_threshold
    assert reset_state["profile_pairs"] == len(enrollment_profile)
    assert reset_state["changes"] == []
    with Session(client.app.state.engine) as db:
        assert identity_service.get_user(db, USER_ID).threshold == enrollment_threshold
        assert adaptive_service.active_profile(db, USER_ID) == enrollment_profile


def test_rebuild_profile_clears_learned_checks(client):
    register_and_enroll(client)
    client.patch("/api/adaptive/setting", json={"learn_from_verified": True})
    submit_check(client, 40, RHYTHM_MS)

    assert client.delete("/api/enroll").status_code == 204
    with Session(client.app.state.engine) as db:
        assert adaptive_service.learned_checks(db, USER_ID) == []


def test_may_learn_check_refuses_someone_else():
    assert adaptive_service.may_learn_check(True, "owner") is True
    assert adaptive_service.may_learn_check(False, "owner") is False
    assert adaptive_service.may_learn_check(True, "someone_else") is False


def test_learning_never_uses_someone_else_checks(client):
    register_and_enroll(client)
    with Session(client.app.state.engine) as db:
        initial_threshold = identity_service.get_user(db, USER_ID).threshold
        initial_profile = build_profile(enrollment_service.enrollment_digraphs(db, USER_ID))

    client.patch("/api/adaptive/setting", json={"learn_from_verified": True})
    sentence = client.get("/api/someone-else").json()
    someone_else = client.post("/api/someone-else", json=submission_for(sentence, 50, RHYTHM_MS))

    assert someone_else.status_code == 200
    assert someone_else.json()["status"] == "accepted"
    assert someone_else.json()["result"]["label"] == "someone_else"

    state = client.get("/api/adaptive").json()
    assert state["learned_count"] == 0
    assert state["changes"] == []
    with Session(client.app.state.engine) as db:
        assert identity_service.get_user(db, USER_ID).threshold == initial_threshold
        assert adaptive_service.active_profile(db, USER_ID) == initial_profile


def test_setting_off_after_learning_scores_with_enrollment_only(client):
    register_and_enroll(client)
    with Session(client.app.state.engine) as db:
        enrollment_threshold = identity_service.get_user(db, USER_ID).threshold
        enrollment_profile = build_profile(enrollment_service.enrollment_digraphs(db, USER_ID))

    client.patch("/api/adaptive/setting", json={"learn_from_verified": True})
    submit_check(client, 60, RHYTHM_MS)
    learned_state = submit_check(client, 61, RHYTHM_MS)
    assert learned_state["status"] == "verified"
    learned_threshold = client.get("/api/adaptive").json()["current_threshold"]

    off_state = client.patch("/api/adaptive/setting", json={"learn_from_verified": False}).json()

    assert off_state["learned_count"] == 2
    assert off_state["active_count"] == DEFAULT_VERIFIER_SETTINGS.enrollment_samples
    assert off_state["current_threshold"] == enrollment_threshold
    with Session(client.app.state.engine) as db:
        assert adaptive_service.active_profile(db, USER_ID) == enrollment_profile

    on_state = client.patch("/api/adaptive/setting", json={"learn_from_verified": True}).json()

    assert on_state["learned_count"] == 2
    assert on_state["current_threshold"] == learned_threshold
