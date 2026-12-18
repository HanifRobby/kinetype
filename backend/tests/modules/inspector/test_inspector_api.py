from conftest import enroll_one, register_and_login, submission_for
from sqlalchemy import text
from sqlmodel import Session

from kinetype.modules.keystrokes.verifier import DEFAULT_VERIFIER_SETTINGS

PASSWORD = "correct horse"


def enroll_and_check(client, username: str = "nadia") -> dict:
    register_and_login(client, username, PASSWORD)
    for seed in range(DEFAULT_VERIFIER_SETTINGS.enrollment_samples):
        enroll_one(client, seed)
    client.post("/api/logout")
    client.post("/api/login", json={"username": username, "password": PASSWORD})

    challenge = client.get("/api/challenge").json()
    outcome = client.post("/api/challenge", json=submission_for(challenge, 2)).json()
    assert outcome["status"] == "verified"
    return {"attempt": outcome["result"], "submission": submission_for(challenge, 2)}


def test_attempt_inspection_returns_the_stored_events_and_their_analysis(client):
    checked = enroll_and_check(client)
    attempt = checked["attempt"]

    response = client.get(f"/api/inspect/attempts/{attempt['id']}")

    assert response.status_code == 200
    body = response.json()
    submitted = checked["submission"]["events"]
    assert body["source"] == "attempt"
    assert body["label"] == "owner"
    assert body["typed_text"] == checked["submission"]["typed_text"]
    assert [
        {key: event[key] for key in ("code", "key", "down", "up")} for event in body["events"]
    ] == submitted
    assert body["events"][0]["hold_ms"] == submitted[0]["up"] - submitted[0]["down"]
    assert body["timestamp_resolution_ms"] == 0.1
    assert body["gap_limit_ms"] == DEFAULT_VERIFIER_SETTINGS.outlier_gap_ms
    assert len(body["pairs"]) == len(submitted) - 1
    used_codes = {pair["pair_code"] for pair in attempt["pairs"]}
    for pair in body["pairs"]:
        assert pair["status"] == ("used" if pair["pair_code"] in used_codes else "not_in_profile")
    assert sum(bin_["count"] for bin_ in body["down_down_histogram"]) == len(submitted) - 1
    assert body["quantization"]["interval_count"] > 0
    assert set(body["quantization"]) == {"step_ms", "concentration", "interval_count"}
    assert {event["verifier_skips"] for event in body["events"]} == {False}


def test_attempt_without_stored_comparisons_says_no_score_was_made(client):
    attempt = enroll_and_check(client)["attempt"]
    with Session(client.app.state.engine) as db:
        db.exec(
            text(
                "UPDATE attempts SET details = json_set(details, '$.comparisons', json('[]'))"
                " WHERE id = :id"
            ).bindparams(id=attempt["id"])
        )
        db.commit()

    body = client.get(f"/api/inspect/attempts/{attempt['id']}").json()

    assert {pair["status"] for pair in body["pairs"]} == {"too_few_shared_pairs"}


def test_someone_else_attempt_inspection_carries_its_label(client):
    enroll_and_check(client)
    sentence = client.get("/api/someone-else").json()
    outcome = client.post("/api/someone-else", json=submission_for(sentence, 3)).json()

    body = client.get(f"/api/inspect/attempts/{outcome['result']['id']}").json()

    assert body["label"] == "someone_else"


def test_enrollment_samples_are_listed_and_inspected(client):
    enroll_and_check(client)

    samples = client.get("/api/inspect/samples").json()

    assert len(samples) == DEFAULT_VERIFIER_SETTINGS.enrollment_samples
    assert set(samples[0]) == {"id", "created_at", "sentence", "key_count"}

    response = client.get(f"/api/inspect/samples/{samples[0]['id']}")

    assert response.status_code == 200
    body = response.json()
    assert body["source"] == "sample"
    assert body["label"] is None
    assert body["sentence"] == samples[0]["sentence"]
    assert len(body["events"]) == samples[0]["key_count"]
    assert {pair["status"] for pair in body["pairs"]} == {"used"}


def test_challenge_sample_is_not_an_enrollment_sample(client):
    attempt = enroll_and_check(client)["attempt"]
    enrollment_ids = {sample["id"] for sample in client.get("/api/inspect/samples").json()}
    challenge_sample_id = max(enrollment_ids) + 1

    assert client.get(f"/api/inspect/samples/{challenge_sample_id}").status_code == 404
    assert client.get(f"/api/inspect/attempts/{attempt['id']}").status_code == 200


def test_other_users_data_is_404(client):
    nadia = enroll_and_check(client)["attempt"]
    nadia_sample = client.get("/api/inspect/samples").json()[0]
    client.post("/api/logout")
    enroll_and_check(client, "omar")

    assert client.get(f"/api/inspect/attempts/{nadia['id']}").status_code == 404
    assert client.get(f"/api/inspect/samples/{nadia_sample['id']}").status_code == 404
    assert client.get("/api/inspect/attempts/999").status_code == 404


def test_inspection_requires_verified_session(client):
    paths = ("/api/inspect/samples", "/api/inspect/samples/1", "/api/inspect/attempts/1")
    for path in paths:
        assert client.get(path).status_code == 401

    register_and_login(client)

    for path in paths:
        assert client.get(path).status_code == 401
