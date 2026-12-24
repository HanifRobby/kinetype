from concurrent.futures import ThreadPoolExecutor

import pytest
from conftest import (
    RHYTHM_MS,
    enroll_one,
    fill_every_user_table,
    register_and_login,
    row_counts,
    submission_for,
    user_id_of,
    wait_for_a_blocked_connection,
)
from fastapi.testclient import TestClient
from sqlmodel import Session

from kinetype.modules.adaptive import service as adaptive_service
from kinetype.modules.check_limits import service as check_limits_service
from kinetype.modules.enrollment import service as enrollment_service
from kinetype.modules.identity import service as identity_service
from kinetype.modules.keystrokes.verifier import DEFAULT_VERIFIER_SETTINGS
from kinetype.modules.samples import service as samples_service
from kinetype.modules.sentences import service as sentences_service
from kinetype.modules.tags import service as tags_service

REQUIRED = DEFAULT_VERIFIER_SETTINGS.enrollment_samples
HISTORY_TABLES = ("attempt_tags", "learned_checks", "attempts", "samples")


def history_rows(client, user_id: int) -> list[int]:
    counts = row_counts(client, user_id)
    return [counts[name] for name in HISTORY_TABLES]


def is_enrolled(client, user_id: int) -> bool:
    with Session(client.app.state.engine) as db:
        return identity_service.is_enrolled(identity_service.get_user(db, user_id))


def another_client(client) -> TestClient:
    return TestClient(client.app, base_url="https://testserver", cookies=dict(client.cookies))


def reset_from_another_request(client) -> int:
    return another_client(client).delete("/api/enroll").status_code


def test_public_reset_removes_the_history_of_that_user_only(public_client):
    other_id = fill_every_user_table(public_client, "omar")
    public_client.post("/api/logout")
    user_id = fill_every_user_table(public_client)
    other_rows = row_counts(public_client, other_id)
    assert 0 not in history_rows(public_client, user_id)

    assert public_client.delete("/api/enroll").status_code == 204

    assert history_rows(public_client, user_id) == [0, 0, 0, 0]
    assert row_counts(public_client, other_id) == other_rows
    assert public_client.get("/api/session").json()["stage"] == "password_ok"
    for seed in range(REQUIRED):
        enroll_one(public_client, seed)
    export = public_client.get("/api/export.json").json()
    assert export["attempts"] == []
    assert len(export["enrollment_samples"]) == REQUIRED


def test_public_reset_keeps_the_count_of_failed_tries(public_client):
    user_id = fill_every_user_table(public_client)
    challenge = public_client.get("/api/challenge").json()
    public_client.post("/api/challenge", json=submission_for(challenge, 5, 2 * RHYTHM_MS))

    assert public_client.delete("/api/enroll").status_code == 204

    with Session(public_client.app.state.engine) as db:
        assert check_limits_service.try_state(db, user_id).attempts_left == 2


def test_local_reset_keeps_the_checks(client):
    user_id = fill_every_user_table(client)
    before = row_counts(client, user_id)

    assert client.delete("/api/enroll").status_code == 204

    after = row_counts(client, user_id)
    assert after["attempts"] == before["attempts"]
    assert after["attempt_tags"] == before["attempt_tags"]
    assert after["samples"] == before["samples"] - REQUIRED
    assert after["learned_checks"] == 0


@pytest.mark.parametrize(
    ("module", "step"),
    [
        (samples_service, "delete_samples_of_user"),
        (identity_service, "next_session_version"),
    ],
)
def test_public_reset_that_fails_changes_nothing(public_client, monkeypatch, module, step):
    user_id = fill_every_user_table(public_client)
    rows = row_counts(public_client, user_id)

    def fail(*args, **kwargs):
        raise RuntimeError("database stopped")

    monkeypatch.setattr(module, step, fail)
    with pytest.raises(RuntimeError, match="database stopped"):
        public_client.delete("/api/enroll")
    monkeypatch.undo()

    assert row_counts(public_client, user_id) == rows
    assert is_enrolled(public_client, user_id)
    assert public_client.get("/api/session").json()["stage"] == "verified"


def present_check_sentence(client) -> dict:
    with Session(client.app.state.engine) as db:
        issued = sentences_service.find_issued(db, user_id_of(client), "check")
        sentence = sentences_service.get_sentence(db, issued.sentence_id)
        return {"sentence_id": sentence.id, "text": sentence.text}


def submit_check(client):
    return client.post(
        "/api/challenge", json=submission_for(present_check_sentence(client), seed=4)
    )


def change_tags(client):
    attempt_id = client.get("/api/attempts").json()[0]["id"]
    return client.put(f"/api/attempts/{attempt_id}/tags", json={"tags": ["laptop"]})


def change_setting(client):
    return client.patch("/api/adaptive/setting", json={"learn_from_verified": True})


def reset_learned(client):
    return client.post("/api/adaptive/reset")


def reset_profile(client):
    return client.delete("/api/enroll")


@pytest.mark.parametrize(
    ("send", "module", "step"),
    [
        (submit_check, samples_service, "save_sample"),
        (submit_check, adaptive_service, "may_learn_check"),
        (change_tags, tags_service, "set_tags"),
        (change_setting, identity_service, "set_learning_enabled"),
        (change_setting, identity_service, "set_threshold"),
        (reset_learned, identity_service, "set_threshold"),
        (reset_profile, enrollment_service, "reset_enrollment"),
    ],
)
def test_change_that_is_running_during_a_reset_is_401_and_writes_nothing(
    public_client, monkeypatch, send, module, step
):
    user_id = fill_every_user_table(public_client)
    original_step = getattr(module, step)
    reset_statuses = []

    def reset_first(*args, **kwargs):
        monkeypatch.setattr(module, step, original_step)
        reset_statuses.append(reset_from_another_request(public_client))
        return original_step(*args, **kwargs)

    monkeypatch.setattr(module, step, reset_first)

    response = send(public_client)

    assert reset_statuses == [204]
    assert response.status_code == 401
    assert history_rows(public_client, user_id) == [0, 0, 0, 0]
    assert not is_enrolled(public_client, user_id)


def test_running_reset_never_removes_a_newer_enrollment(public_client, monkeypatch):
    user_id = fill_every_user_table(public_client)
    original_reset = enrollment_service.reset_enrollment

    def reset_and_enroll_first(*args, **kwargs):
        monkeypatch.setattr(enrollment_service, "reset_enrollment", original_reset)
        other = another_client(public_client)
        assert other.delete("/api/enroll").status_code == 204
        enroll_one(other, seed=1)
        return original_reset(*args, **kwargs)

    monkeypatch.setattr(enrollment_service, "reset_enrollment", reset_and_enroll_first)

    assert public_client.delete("/api/enroll").status_code == 401
    assert row_counts(public_client, user_id)["samples"] == 1


@pytest.mark.parametrize(
    ("module", "step"),
    [(enrollment_service, "submit_sample"), (samples_service, "refuse_stored_timings")],
)
def test_sample_that_is_running_during_a_reset_is_401_and_is_not_stored(
    public_client, monkeypatch, module, step
):
    register_and_login(public_client)
    user_id = user_id_of(public_client)
    for seed in range(REQUIRED - 1):
        enroll_one(public_client, seed)
    original_step = getattr(module, step)

    def finish_and_reset_first(*args, **kwargs):
        monkeypatch.setattr(module, step, original_step)
        other = another_client(public_client)
        assert enroll_one(other, REQUIRED)["profile_ready"] is True
        assert other.delete("/api/enroll").status_code == 204
        return original_step(*args, **kwargs)

    sentence = public_client.get("/api/enroll/next").json()
    monkeypatch.setattr(module, step, finish_and_reset_first)

    response = public_client.post("/api/enroll", json=submission_for(sentence, seed=9))

    assert response.status_code == 401
    assert history_rows(public_client, user_id) == [0, 0, 0, 0]


def needs_row_locks(client) -> None:
    if client.app.state.engine.dialect.name != "postgresql":
        pytest.skip("needs row locks")


@pytest.mark.parametrize(
    "send",
    [submit_check, change_tags, change_setting, reset_learned],
)
def test_change_that_waits_for_a_reset_writes_nothing(public_client, monkeypatch, send):
    needs_row_locks(public_client)
    user_id = fill_every_user_table(public_client)
    delete_samples = samples_service.delete_samples_of_user

    with ThreadPoolExecutor() as pool:
        changes = []

        def delete_while_a_change_waits(db, user_id):
            changes.append(pool.submit(send, public_client))
            wait_for_a_blocked_connection(public_client)
            delete_samples(db, user_id)

        monkeypatch.setattr(samples_service, "delete_samples_of_user", delete_while_a_change_waits)
        reset_status = reset_from_another_request(public_client)

    monkeypatch.undo()
    assert reset_status == 204
    assert changes[0].result().status_code == 401
    assert history_rows(public_client, user_id) == [0, 0, 0, 0]
    assert not is_enrolled(public_client, user_id)


@pytest.mark.parametrize("send", [submit_check, change_tags, change_setting])
def test_reset_waits_for_a_running_change_and_removes_its_rows(public_client, monkeypatch, send):
    needs_row_locks(public_client)
    user_id = fill_every_user_table(public_client)
    lock_user = identity_service.lock_user

    with ThreadPoolExecutor() as pool:
        resets = []

        def lock_and_start_the_reset(*args, **kwargs):
            monkeypatch.setattr(identity_service, "lock_user", lock_user)
            result = lock_user(*args, **kwargs)
            resets.append(pool.submit(reset_from_another_request, public_client))
            wait_for_a_blocked_connection(public_client)
            return result

        monkeypatch.setattr(identity_service, "lock_user", lock_and_start_the_reset)
        send(public_client)

    assert [reset.result() for reset in resets] == [204]
    assert history_rows(public_client, user_id) == [0, 0, 0, 0]
    assert not is_enrolled(public_client, user_id)
