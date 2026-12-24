import asyncio
import csv
import io
import json
from dataclasses import asdict
from datetime import datetime

import pytest
from conftest import (
    enroll_and_verify,
    register_and_enroll,
    register_and_login,
    submission_for,
    user_id_of,
)
from sqlmodel import Session

from kinetype import heavy_jobs
from kinetype.heavy_jobs import heavy_job_slot
from kinetype.modules.challenge import service as challenge_service
from kinetype.modules.export import service as export_service
from kinetype.modules.identity import service as identity_service
from kinetype.modules.keystrokes.verifier import DEFAULT_VERIFIER_SETTINGS
from kinetype.modules.samples import service as samples_service
from kinetype.modules.sentences import service as sentences_service
from kinetype.modules.tags import service as tags_service

EXPORT_PATHS = ["/api/export.json", "/api/export.csv"]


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


def test_export_has_every_check_also_past_the_history_limit(client, monkeypatch):
    rejected, verified = enroll_and_verify(client)
    monkeypatch.setattr(challenge_service, "HISTORY_LIMIT", 1)
    monkeypatch.setattr(export_service, "BATCH_SIZE", 1)

    data = client.get("/api/export.json").json()
    rows = list(csv.DictReader(io.StringIO(client.get("/api/export.csv").text)))

    attempt_ids = [rejected["id"], verified["id"]]
    assert [attempt["id"] for attempt in data["attempts"]] == attempt_ids
    assert [int(row["attempt_id"]) for row in rows] == attempt_ids


def test_json_export_keeps_its_structure_and_field_order(client):
    _, verified = enroll_and_verify(client)
    client.put(f"/api/attempts/{verified['id']}/tags", json={"tags": ["tired"]})

    response = client.get("/api/export.json")

    exported_at = response.json()["exported_at"]
    assert datetime.fromisoformat(exported_at).tzinfo is not None
    with Session(client.app.state.engine) as db:
        user_id = user_id_of(client)
        user = identity_service.get_user(db, user_id)
        attempts = challenge_service.list_attempts(db, user_id, oldest_first=True)
        samples = {
            sample.id: sample
            for sample in samples_service.samples_by_ids(
                db, user_id, [attempt.sample_id for attempt in attempts]
            )
        }

        def sample_fields(sample) -> dict:
            return {
                "sample_id": sample.id,
                "sentence_id": sample.sentence_id,
                "sentence": sentences_service.get_sentence(db, sample.sentence_id).text,
                "typed_text": sample.typed_text,
                "events": sample.events,
            }

        expected = {
            "exported_at": exported_at,
            "user": {
                "username": "nadia",
                "created_at": user.created_at.isoformat(),
                "threshold": user.threshold,
                "consented_at": None,
                "consent_version": None,
            },
            "verifier_settings": asdict(DEFAULT_VERIFIER_SETTINGS)
            | {"features": ["down_down", "hold", "up_down"], "threshold": user.threshold},
            "enrollment_samples": [
                {"created_at": sample.created_at.isoformat(), **sample_fields(sample)}
                for sample in samples_service.enrollment_samples(db, user_id)
            ],
            "attempts": [
                {
                    "id": attempt.id,
                    "created_at": attempt.created_at.isoformat(),
                    "score": attempt.score,
                    "threshold": attempt.threshold,
                    "decision": "verified" if attempt.accepted else "rejected",
                    "tags": ["tired"] if attempt.id == verified["id"] else [],
                    **sample_fields(samples[attempt.sample_id]),
                    "details": attempt.details,
                }
                for attempt in attempts
            ],
        }

    assert response.text == json.dumps(expected, ensure_ascii=False, separators=(",", ":"))


def test_export_of_an_account_without_checks_is_complete(client):
    register_and_enroll(client)

    assert client.get("/api/export.json").json()["attempts"] == []
    assert len(client.get("/api/export.csv").text.splitlines()) == 1


@pytest.mark.parametrize("path", EXPORT_PATHS)
def test_export_holds_no_database_connection_between_groups(client, monkeypatch, path):
    enroll_and_verify(client)
    monkeypatch.setattr(export_service, "BATCH_SIZE", 1)
    read_groups = export_service.attempt_groups
    open_transactions = []

    def watched_groups(db, *args):
        for group in read_groups(db, *args):
            open_transactions.append(db.in_transaction())
            yield group

    monkeypatch.setattr(export_service, "attempt_groups", watched_groups)

    assert client.get(path).status_code == 200
    assert open_transactions == [False, False]


@pytest.mark.parametrize("path", EXPORT_PATHS)
def test_export_breaks_off_when_checks_are_removed_meanwhile(client, monkeypatch, path):
    enroll_and_verify(client)
    monkeypatch.setattr(export_service, "BATCH_SIZE", 1)
    read_groups = export_service.attempt_groups

    def remove_checks_after_the_first_group(db, user_id, *args):
        for group in read_groups(db, user_id, *args):
            yield group
            challenge_service.delete_attempts(db, user_id)
            db.commit()

    monkeypatch.setattr(export_service, "attempt_groups", remove_checks_after_the_first_group)

    with pytest.raises(export_service.IncompleteExportError):
        client.get(path)

    assert not heavy_job_slot.locked()


def remove_checks(client) -> None:
    with Session(client.app.state.engine) as db:
        user_id = user_id_of(client)
        tags_service.delete_tags_of_user(db, user_id)
        challenge_service.delete_attempts(db, user_id)
        db.commit()


@pytest.mark.parametrize("path", EXPORT_PATHS)
def test_export_breaks_off_when_checks_are_removed_after_its_first_part(client, monkeypatch, path):
    enroll_and_verify(client)
    read_groups = export_service.attempt_groups

    def remove_checks_before_the_first_group(*args):
        remove_checks(client)
        yield from read_groups(*args)

    monkeypatch.setattr(export_service, "attempt_groups", remove_checks_before_the_first_group)

    with pytest.raises(export_service.IncompleteExportError):
        client.get(path)


@pytest.mark.parametrize("path", EXPORT_PATHS)
def test_export_never_leaves_out_only_the_tags_of_removed_checks(client, monkeypatch, path):
    _, verified = enroll_and_verify(client)
    client.put(f"/api/attempts/{verified['id']}/tags", json={"tags": ["tired"]})
    read_tags = tags_service.tags_by_attempt

    def remove_checks_first(*args):
        remove_checks(client)
        return read_tags(*args)

    monkeypatch.setattr(tags_service, "tags_by_attempt", remove_checks_first)

    with pytest.raises(export_service.IncompleteExportError):
        client.get(path)


@pytest.mark.parametrize("path", EXPORT_PATHS)
def test_client_that_stops_reading_gives_the_slot_back(client, monkeypatch, path):
    enroll_and_verify(client)
    monkeypatch.setattr(heavy_jobs, "SEND_TIMEOUT_S", 0.05)

    async def wait_forever(*args):
        await asyncio.Event().wait()

    async def finishes_without_the_client() -> bool:
        export = asyncio.create_task(
            client.app(export_scope(client, path), wait_forever, wait_forever)
        )
        finished, _ = await asyncio.wait([export], timeout=3)
        export.cancel()
        await asyncio.wait([export])
        return bool(finished)

    assert asyncio.run(finishes_without_the_client())
    assert not heavy_job_slot.locked()


def export_scope(client, path: str) -> dict:
    return {
        "type": "http",
        "asgi": {"version": "3.0", "spec_version": "2.3"},
        "method": "GET",
        "path": path,
        "query_string": b"",
        "headers": [(b"cookie", f"session={client.cookies['session']}".encode())],
    }


@pytest.mark.parametrize("path", EXPORT_PATHS)
def test_broken_export_never_sends_the_end_of_the_file(client, monkeypatch, path):
    enroll_and_verify(client)
    messages = []

    def broken_groups(*args):
        raise export_service.IncompleteExportError
        yield

    async def receive():
        await asyncio.Event().wait()

    async def send(message):
        messages.append(message)

    monkeypatch.setattr(export_service, "attempt_groups", broken_groups)

    with pytest.raises(export_service.IncompleteExportError):
        asyncio.run(client.app(export_scope(client, path), receive, send))

    assert messages[0]["status"] == 200
    assert all(message["more_body"] for message in messages[1:])


@pytest.mark.parametrize("path", EXPORT_PATHS)
def test_export_is_refused_while_another_heavy_job_runs(client, path):
    register_and_enroll(client)

    with heavy_job_slot:
        response = client.get(path)

    assert response.status_code == 429
    assert response.json() == {"detail": "Another replay or download is running. Try again soon."}
    assert client.get(path).status_code == 200
    assert not heavy_job_slot.locked()
