import pytest
from conftest import (
    RHYTHM_MS,
    enroll_and_verify,
    enroll_one,
    register_and_enroll,
    register_and_login,
    submission_for,
)

from kinetype.heavy_jobs import heavy_job_slot
from kinetype.modules.challenge import service as challenge_service
from kinetype.modules.keystrokes.verifier import ADAPTIVE_WINDOW_SIZE
from kinetype.modules.lab import service as lab_service

DEFAULT_PARAMETERS = {
    "min_shared_pairs": 10,
    "distance_clip": 3.0,
    "mad_epsilon_ms": 5.0,
    "threshold_margin": 0.05,
    "fallback_threshold": 0.6,
    "outlier_gap_ms": 1500.0,
    "features": ["down_down", "up_down", "hold"],
    "learn_from_verified": False,
    "poison_attempt_id": None,
}


def enroll_and_check_twice(client) -> None:
    register_and_enroll(client)
    for seed, rhythm_ms in ((1, 2 * RHYTHM_MS), (2, RHYTHM_MS)):
        challenge = client.get("/api/challenge").json()
        client.post("/api/challenge", json=submission_for(challenge, seed, rhythm_ms))


def replay(client, **changes) -> dict:
    response = client.post("/api/lab/replay", json={**DEFAULT_PARAMETERS, **changes})
    assert response.status_code == 200
    return response.json()


def test_defaults_match_the_live_verifier_and_give_the_bounds(client):
    register_and_enroll(client)

    response = client.get("/api/lab/defaults")

    assert response.status_code == 200
    assert response.json() == {
        "parameters": {
            **DEFAULT_PARAMETERS,
            "ratio_tolerance": 1.25,
            "methods": ["median_mad", "scaled_manhattan", "gunetti_picardi"],
        },
        "bounds": {
            "min_shared_pairs": {"min": 1, "max": 80, "step": 1, "whole": True},
            "distance_clip": {"min": 0.5, "max": 10, "step": 0.5, "whole": False},
            "mad_epsilon_ms": {"min": 0.5, "max": 50, "step": 0.5, "whole": False},
            "threshold_margin": {"min": 0, "max": 0.5, "step": 0.01, "whole": False},
            "fallback_threshold": {"min": 0, "max": 1, "step": 0.01, "whole": False},
            "outlier_gap_ms": {"min": 200, "max": 5000, "step": 50, "whole": False},
            "ratio_tolerance": {"min": 1.05, "max": 3, "step": 0.05, "whole": False},
        },
    }


def test_replay_accepts_a_decimal_pause_limit(client):
    register_and_enroll(client)

    replay(client, outlier_gap_ms=1234.5)


def test_default_parameters_reproduce_stored_scores_and_threshold(client):
    enroll_and_check_twice(client)

    result = replay(client)

    assert result["threshold"]["value"] == result["threshold"]["default_value"]
    assert result["threshold"]["method"] == "leave_one_out"
    assert len(result["threshold"]["leave_one_out_scores"]) == 5
    assert len(result["attempts"]) == 2
    for attempt in result["attempts"]:
        assert attempt["new_score"] == attempt["original_score"]
        assert attempt["new_accepted"] == attempt["original_accepted"]
        assert attempt["changed"] is False


def test_too_many_required_pairs_falls_back_and_changes_decisions(client):
    enroll_and_check_twice(client)
    stored_attempts = client.get("/api/attempts").json()
    stored_me = client.get("/api/me").json()

    result = replay(client, min_shared_pairs=80, fallback_threshold=0.7)

    assert result["threshold"]["value"] == 0.7
    assert result["threshold"]["method"] == "fallback"
    assert [attempt["new_score"] for attempt in result["attempts"]] == [None, None]
    assert all(attempt["changed"] for attempt in result["attempts"])
    assert client.get("/api/attempts").json() == stored_attempts
    assert client.get("/api/me").json() == stored_me


def test_parameters_out_of_range_are_rejected(client):
    register_and_enroll(client)

    for changes in (
        {"features": []},
        {"features": ["speed"]},
        {"mad_epsilon_ms": 0},
        {"distance_clip": 50},
        {"min_shared_pairs": 0},
        {"threshold_margin": -0.1},
        {"fallback_threshold": 1.5},
        {"outlier_gap_ms": 10},
    ):
        response = client.post("/api/lab/replay", json={**DEFAULT_PARAMETERS, **changes})
        assert response.status_code == 422, changes


def test_lab_requires_verified_session(client):
    assert client.get("/api/lab/defaults").status_code == 401
    assert client.post("/api/lab/replay", json=DEFAULT_PARAMETERS).status_code == 401

    register_and_login(client)

    assert client.get("/api/lab/defaults").status_code == 401
    assert client.post("/api/lab/replay", json=DEFAULT_PARAMETERS).status_code == 401


def check_once(client, seed: int, rhythm_ms: float = RHYTHM_MS) -> None:
    challenge = client.get("/api/challenge").json()
    client.post("/api/challenge", json=submission_for(challenge, seed, rhythm_ms))


def test_checks_from_a_previous_profile_are_left_out(client):
    enroll_and_check_twice(client)
    assert client.delete("/api/enroll").status_code == 204
    for seed in range(20, 25):
        enroll_one(client, seed)
    check_once(client, 30)

    result = replay(client)

    assert result["threshold"]["value"] == result["threshold"]["default_value"]
    assert len(result["attempts"]) == 1
    assert result["older_attempts"] == 2
    assert result["attempts"][0]["changed"] is False


def test_check_without_its_sample_is_left_out(client):
    enroll_and_check_twice(client)
    engine = client.app.state.engine
    if engine.dialect.name != "sqlite":
        pytest.skip("PostgreSQL constraints prevent intentionally orphaned samples")

    connection = engine.raw_connection()
    try:
        connection.execute("PRAGMA foreign_keys=OFF")
        connection.commit()
        connection.execute("DELETE FROM samples WHERE id = (SELECT MIN(sample_id) FROM attempts)")
        connection.commit()
    finally:
        connection.execute("PRAGMA foreign_keys=ON")
        connection.commit()
        connection.close()

    result = replay(client)

    assert len(result["attempts"]) == 1
    assert result["missing_samples"] == 1
    assert result["older_attempts"] == 0


def enroll_and_check(client) -> None:
    register_and_enroll(client)
    for seed, rhythm_ms in ((1, 2 * RHYTHM_MS), (2, RHYTHM_MS), (3, 1.2 * RHYTHM_MS)):
        check_once(client, seed, rhythm_ms)


def test_replay_compares_every_method_against_its_own_threshold(client):
    enroll_and_check(client)

    result = replay(client)

    methods = result["methods"]
    assert [method["name"] for method in methods] == [
        "median_mad",
        "scaled_manhattan",
        "gunetti_picardi",
    ]
    for method in methods:
        threshold = method["threshold"]
        assert len(threshold["leave_one_out_scores"]) == 5
        assert threshold["margin"] == 0.05
        assert [attempt["id"] for attempt in method["attempts"]] == [
            attempt["id"] for attempt in result["attempts"]
        ]
        for attempt in method["attempts"]:
            assert attempt["accepted"] == (attempt["score"] >= threshold["value"])


def test_median_mad_method_matches_the_lab_replay(client):
    enroll_and_check(client)

    result = replay(client)

    median_mad = result["methods"][0]
    assert median_mad["threshold"]["value"] == result["threshold"]["value"]
    assert [attempt["score"] for attempt in median_mad["attempts"]] == [
        attempt["new_score"] for attempt in result["attempts"]
    ]
    assert median_mad["disagreements"] == []


def test_disagreements_list_checks_decided_unlike_median_mad(client):
    enroll_and_check(client)

    result = replay(client, threshold_margin=0.5)

    baseline = {attempt["id"]: attempt["accepted"] for attempt in result["methods"][0]["attempts"]}
    for method in result["methods"][1:]:
        assert method["disagreements"] == [
            attempt["id"]
            for attempt in method["attempts"]
            if attempt["accepted"] != baseline[attempt["id"]]
        ]


def test_replay_runs_only_the_chosen_methods_plus_median_mad(client):
    enroll_and_check(client)

    result = replay(client, methods=["gunetti_picardi"])

    assert [method["name"] for method in result["methods"]] == ["median_mad", "gunetti_picardi"]


def test_replay_without_methods_or_tolerance_uses_the_defaults(client):
    register_and_enroll(client)

    response = client.post("/api/lab/replay", json=DEFAULT_PARAMETERS)

    assert response.status_code == 200
    assert len(response.json()["methods"]) == 3


def test_unknown_method_or_tolerance_out_of_range_is_rejected(client):
    register_and_enroll(client)

    for changes in ({"methods": ["euclid"]}, {"ratio_tolerance": 1}, {"ratio_tolerance": 4}):
        response = client.post("/api/lab/replay", json={**DEFAULT_PARAMETERS, **changes})
        assert response.status_code == 422, changes


def test_replay_labels_someone_else_attempts(client):
    enroll_and_check_twice(client)
    sentence = client.get("/api/someone-else").json()
    client.post("/api/someone-else", json=submission_for(sentence, 9, 2 * RHYTHM_MS))

    result = replay(client)

    assert [attempt["label"] for attempt in result["attempts"]] == [
        "someone_else",
        "owner",
        "owner",
    ]


def test_learning_replay_processes_in_time_order_without_saving(client):
    register_and_enroll(client)
    check_once(client, 1, 2 * RHYTHM_MS)
    check_once(client, 2, RHYTHM_MS)
    check_once(client, 3, RHYTHM_MS)
    stored_me = client.get("/api/me").json()
    stored_adaptive = client.get("/api/adaptive").json()

    result = replay(client, learn_from_verified=True)

    adaptive = result["adaptive"]
    assert adaptive is not None
    steps = adaptive["steps"]
    assert len(steps) == 3
    assert [step["created_at"] for step in steps] == sorted(step["created_at"] for step in steps)
    assert [step["learned"] for step in steps] == [False, True, True]
    assert adaptive["learned_count"] == 2
    assert adaptive["final_threshold"] == result["threshold"]["value"]
    assert len(result["threshold"]["leave_one_out_scores"]) == 7
    assert client.get("/api/me").json() == stored_me
    assert client.get("/api/adaptive").json() == stored_adaptive


def test_learning_replay_caps_window_at_n_samples(client):
    register_and_enroll(client)
    for seed in range(1, ADAPTIVE_WINDOW_SIZE + 2):
        check_once(client, seed, RHYTHM_MS)

    result = replay(client, learn_from_verified=True)

    assert result["adaptive"]["learned_count"] == ADAPTIVE_WINDOW_SIZE + 1
    assert len(result["threshold"]["leave_one_out_scores"]) == ADAPTIVE_WINDOW_SIZE


def test_learning_replay_never_learns_someone_else_checks(client):
    register_and_enroll(client)
    sentence = client.get("/api/someone-else").json()
    someone_else = client.post(
        "/api/someone-else", json=submission_for(sentence, 8, RHYTHM_MS)
    ).json()
    assert someone_else["status"] == "accepted"
    check_once(client, 9, RHYTHM_MS)

    result = replay(client, learn_from_verified=True)

    steps = result["adaptive"]["steps"]
    assert [step["learned"] for step in steps] == [False, True]
    assert result["adaptive"]["learned_count"] == 1


def test_poisoning_demo_learns_chosen_someone_else_check_and_reports_drift(client):
    register_and_enroll(client)
    first_sentence = client.get("/api/someone-else").json()
    poison_check = client.post(
        "/api/someone-else", json=submission_for(first_sentence, 10, 2 * RHYTHM_MS)
    ).json()
    second_sentence = client.get("/api/someone-else").json()
    later_stranger = client.post(
        "/api/someone-else", json=submission_for(second_sentence, 11, 1.8 * RHYTHM_MS)
    ).json()
    check_once(client, 12, RHYTHM_MS)
    stored_me = client.get("/api/me").json()

    poison_id = poison_check["result"]["id"]
    result = replay(client, poison_attempt_id=poison_id)

    poison = result["poison"]
    assert poison is not None
    assert poison["poison_attempt_id"] == poison_id
    assert poison["threshold_after"] >= result["adaptive"]["initial_threshold"]
    assert poison["threshold_delta"] == round(
        poison["threshold_after"] - poison["threshold_before"], 2
    )
    assert [item["attempt_id"] for item in poison["later_checks"]] == [
        later_stranger["result"]["id"],
        result["attempts"][0]["id"],
    ]
    assert poison["later_checks"][0]["poisoned_score"] != poison["later_checks"][0]["clean_score"]
    assert client.get("/api/me").json() == stored_me


def test_replay_holds_only_the_latest_checks_up_to_the_history_limit(client, monkeypatch):
    _, verified = enroll_and_verify(client)
    monkeypatch.setattr(challenge_service, "HISTORY_LIMIT", 1)

    for changes in ({}, {"learn_from_verified": True}):
        result = replay(client, **changes)

        assert [attempt["id"] for attempt in result["attempts"]] == [verified["id"]]
        assert result["beyond_limit"] == 1


def test_replay_is_refused_while_another_heavy_job_runs(client):
    register_and_enroll(client)

    with heavy_job_slot:
        response = client.post("/api/lab/replay", json=DEFAULT_PARAMETERS)

    assert response.status_code == 429
    assert response.json()["detail"] == "Another replay or download is running. Try again soon."
    replay(client)


def test_replay_slot_is_free_after_a_failed_replay(client, monkeypatch):
    register_and_enroll(client)

    def fail(*_):
        raise RuntimeError

    with monkeypatch.context() as patch:
        patch.setattr(lab_service, "replay", fail)
        with pytest.raises(RuntimeError):
            client.post("/api/lab/replay", json=DEFAULT_PARAMETERS)

    replay(client)
