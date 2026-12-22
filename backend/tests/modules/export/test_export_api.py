import csv
import io

import pytest
from conftest import enroll_and_verify, register_and_login, submission_for

from kinetype.modules.challenge import service as challenge_service
from kinetype.modules.keystrokes.verifier import DEFAULT_VERIFIER_SETTINGS


def test_json_export_has_samples_attempts_events_tags_and_settings(client):
    rejected, verified = enroll_and_verify(client)
    client.put(f"/api/attempts/{verified['id']}/tags", json={"tags": ["tired"]})
    threshold = client.get("/api/me").json()["threshold"]

    response = client.get("/api/export.json")

    assert response.status_code == 200
    assert "attachment" in response.headers["content-disposition"]
    data = response.json()
    assert data["user"]["username"] == "nadia"
    assert data["verifier_settings"]["threshold"] == threshold
    assert data["verifier_settings"]["features"] == ["down_down", "hold", "up_down"]
    assert (
        data["verifier_settings"]["min_shared_pairs"] == DEFAULT_VERIFIER_SETTINGS.min_shared_pairs
    )
    assert len(data["enrollment_samples"]) == DEFAULT_VERIFIER_SETTINGS.enrollment_samples
    assert all(sample["events"] for sample in data["enrollment_samples"])
    assert [attempt["id"] for attempt in data["attempts"]] == [rejected["id"], verified["id"]]
    exported_rejected, exported_verified = data["attempts"]
    assert exported_rejected["decision"] == "rejected"
    assert exported_verified["decision"] == "verified"
    assert exported_verified["tags"] == ["tired"]
    assert exported_verified["score"] == verified["score"]
    assert exported_verified["sentence"] == exported_verified["typed_text"]
    assert {"code", "key", "down", "up"} <= exported_verified["events"][0].keys()
    assert exported_verified["details"]["shared_pairs"] == verified["shared_pairs"]


def test_export_has_no_password_hash_or_secret(client):
    enroll_and_verify(client)

    body = client.get("/api/export.json").text

    assert "password" not in body
    assert "argon2" not in body
    assert '"test"' not in body


def test_export_has_only_own_data(client):
    enroll_and_verify(client)
    client.post("/api/logout")
    enroll_and_verify(client, "omar")

    data = client.get("/api/export.json").json()

    assert data["user"]["username"] == "omar"
    assert len(data["attempts"]) == 2
    assert len(data["enrollment_samples"]) == DEFAULT_VERIFIER_SETTINGS.enrollment_samples


def test_csv_export_has_one_row_per_attempt(client):
    rejected, verified = enroll_and_verify(client)
    client.put(f"/api/attempts/{verified['id']}/tags", json={"tags": ["tired", "fast"]})

    response = client.get("/api/export.csv")

    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/csv")
    assert "attachment" in response.headers["content-disposition"]
    rows = list(csv.DictReader(io.StringIO(response.text)))
    assert [int(row["attempt_id"]) for row in rows] == [rejected["id"], verified["id"]]
    assert rows[1]["decision"] == "verified"
    assert rows[1]["tags"] == "tired;fast"
    assert float(rows[1]["score"]) == verified["score"]
    assert int(rows[1]["key_events"]) > 0


def test_export_requires_verified_session(client):
    for path in ("/api/export.json", "/api/export.csv"):
        assert client.get(path).status_code == 401

    register_and_login(client)

    for path in ("/api/export.json", "/api/export.csv"):
        assert client.get(path).status_code == 401


@pytest.mark.parametrize("prefix", ["=", "+", "-", "@"])
def test_csv_export_cannot_start_a_cell_with_a_formula(client, prefix):
    enroll_and_verify(client)
    step = client.get("/api/challenge").json()
    formula = prefix + step["text"][1:]
    submission = submission_for({**step, "text": formula}, seed=3)
    assert client.post("/api/challenge", json=submission).status_code == 200

    rows = list(csv.DictReader(io.StringIO(client.get("/api/export.csv").text)))

    assert rows[-1]["typed_text"] == "'" + formula
    assert client.get("/api/export.json").json()["attempts"][-1]["typed_text"] == formula


def test_export_holds_only_the_latest_checks_up_to_the_history_limit(client, monkeypatch):
    _, verified = enroll_and_verify(client)
    monkeypatch.setattr(challenge_service, "HISTORY_LIMIT", 1)

    data = client.get("/api/export.json").json()
    rows = list(csv.DictReader(io.StringIO(client.get("/api/export.csv").text)))

    assert [attempt["id"] for attempt in data["attempts"]] == [verified["id"]]
    assert [row["attempt_id"] for row in rows] == [str(verified["id"])]
