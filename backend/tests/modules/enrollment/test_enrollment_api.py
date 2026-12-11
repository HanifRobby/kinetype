from conftest import register_and_login
from typing_factory import typed_events_for

from kinetype.modules.keystrokes.events import KeyEvent, validate_events
from kinetype.modules.keystrokes.features import extract_digraphs
from kinetype.modules.keystrokes.verifier import (
    DEFAULT_VERIFIER_SETTINGS,
    build_profile,
    compute_threshold,
    score_attempt,
)
from kinetype.modules.sentences.service import read_sentence_pool

RHYTHM_MS = 150.0
REQUIRED = DEFAULT_VERIFIER_SETTINGS.enrollment_samples


def submission_for(step: dict, seed: int, rhythm_ms: float = RHYTHM_MS) -> dict:
    return {
        "sentence_id": step["sentence_id"],
        "typed_text": step["text"],
        "events": typed_events_for(step["text"], rhythm_ms, seed),
    }


def enroll_one(client, seed: int) -> dict:
    step = client.get("/api/enroll/next").json()
    response = client.post("/api/enroll", json=submission_for(step, seed))
    assert response.status_code == 200
    return response.json()


def digraphs_for(text: str, rhythm_ms: float, seed: int):
    events = [KeyEvent(**event) for event in typed_events_for(text, rhythm_ms, seed)]
    return extract_digraphs(events, DEFAULT_VERIFIER_SETTINGS.outlier_gap_ms)


def test_five_samples_build_profile_and_verify_session(client):
    register_and_login(client)

    progress = [enroll_one(client, seed) for seed in range(REQUIRED)]

    assert [p["completed"] for p in progress] == [1, 2, 3, 4, 5]
    assert [p["profile_ready"] for p in progress] == [False] * 4 + [True]
    assert client.get("/api/session").json()["stage"] == "verified"
    assert client.get("/api/session").json()["enrolled"] is True
    assert client.get("/api/enroll/next").json() == {
        "sentence_id": None,
        "text": None,
        "completed": REQUIRED,
        "required": REQUIRED,
    }


def test_enroll_next_never_repeats_a_sentence(client):
    register_and_login(client)
    used_ids = []

    for seed in range(REQUIRED):
        step = client.get("/api/enroll/next").json()
        assert step["sentence_id"] not in used_ids
        assert step["completed"] == seed
        used_ids.append(step["sentence_id"])
        client.post("/api/enroll", json=submission_for(step, seed))


def test_enroll_rejects_reused_sentence_with_400(client):
    register_and_login(client)
    step = client.get("/api/enroll/next").json()
    client.post("/api/enroll", json=submission_for(step, 1))

    response = client.post("/api/enroll", json=submission_for(step, 2))

    assert response.status_code == 400
    assert client.get("/api/enroll/next").json()["completed"] == 1


def test_enroll_rejects_invalid_events_with_422(client):
    register_and_login(client)
    step = client.get("/api/enroll/next").json()
    submission = submission_for(step, 1)
    submission["events"] = submission["events"][:3]

    response = client.post("/api/enroll", json=submission)

    assert response.status_code == 422
    assert response.json()["detail"].startswith("Event count must be between")
    assert client.get("/api/enroll/next").json()["completed"] == 0


def test_enroll_rejects_too_many_typos_with_422(client):
    register_and_login(client)
    step = client.get("/api/enroll/next").json()
    submission = submission_for(step, 1)
    submission["typed_text"] = "x" * len(step["text"])

    response = client.post("/api/enroll", json=submission)

    assert response.status_code == 422
    assert response.json() == {"detail": "Too many typos"}
    assert client.get("/api/enroll/next").json()["completed"] == 0


def test_enroll_requires_password_session(client):
    assert client.get("/api/enroll/next").status_code == 401
    assert client.post("/api/enroll", json={}).status_code == 401
    assert client.delete("/api/enroll").status_code == 401


def test_enroll_rejects_sixth_sample_with_409(client):
    register_and_login(client)
    for seed in range(REQUIRED):
        enroll_one(client, seed)

    response = client.post("/api/enroll", json={"sentence_id": 1, "typed_text": "", "events": []})

    assert response.status_code == 409


def test_rebuild_profile_resets_enrollment(client):
    register_and_login(client)
    assert client.delete("/api/enroll").status_code == 401
    for seed in range(REQUIRED):
        enroll_one(client, seed)

    response = client.delete("/api/enroll")

    assert response.status_code == 204
    assert client.get("/api/session").json() == {
        "stage": "password_ok",
        "username": "nadia",
        "enrolled": False,
    }
    assert client.get("/api/enroll/next").json()["completed"] == 0
    assert enroll_one(client, 9)["completed"] == 1


def test_typing_factory_events_pass_validation():
    text = read_sentence_pool()[0]
    events = [KeyEvent(**event) for event in typed_events_for(text, RHYTHM_MS, 1)]

    validate_events(events, text, text)


def test_typing_factory_same_rhythm_passes_and_double_rhythm_fails_on_new_sentence():
    pool = read_sentence_pool()
    enrollment = [digraphs_for(text, RHYTHM_MS, seed) for seed, text in enumerate(pool[:REQUIRED])]
    threshold = compute_threshold(enrollment)
    profile = build_profile(enrollment)

    for seed, text in enumerate(pool[REQUIRED:], start=100):
        genuine = score_attempt(digraphs_for(text, RHYTHM_MS, seed), profile).score
        impostor = score_attempt(digraphs_for(text, 2 * RHYTHM_MS, seed), profile).score
        assert genuine is not None
        assert genuine >= threshold
        assert impostor < threshold
