from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta

import pytest
from conftest import (
    PASSWORD,
    enroll_and_verify,
    fill_every_user_table,
    register_and_login,
    row_counts,
    submission_for,
    user_id_of,
    user_tables,
    wait_for_a_blocked_connection,
)
from sqlalchemy import text
from sqlmodel import Session, SQLModel, col, update

from kinetype.database import utc_now
from kinetype.modules.account import service as account_service
from kinetype.modules.adaptive import service as adaptive_service
from kinetype.modules.check_limits import service as check_limits_service
from kinetype.modules.check_limits.models import CheckLimit
from kinetype.modules.identity import service as identity_service
from kinetype.modules.samples import service as samples_service
from kinetype.modules.tags import service as tags_service

ANONYMOUS = "anonymous"
NEW_PASSWORD = "new correct horse"
TABLES_WITHOUT_USER_REFERENCE = {"users", "sentences"}


def delete_account(client, password: str = PASSWORD):
    return client.post("/api/account/delete", json={"password": password})


def change_password(client, current_password: str = PASSWORD, new_password: str = NEW_PASSWORD):
    return client.post(
        "/api/account/password",
        json={"current_password": current_password, "new_password": new_password},
    )


def end_wait(client, user_id: int) -> None:
    with Session(client.app.state.engine) as db:
        db.exec(
            update(CheckLimit)
            .where(col(CheckLimit.user_id) == user_id)
            .values(wait_until=utc_now() - timedelta(seconds=1))
        )
        db.commit()


def test_every_table_is_known_to_the_account_delete():
    every_table = {table.name for table in SQLModel.metadata.sorted_tables}

    assert every_table - user_tables().keys() == TABLES_WITHOUT_USER_REFERENCE


def test_delete_removes_every_row_of_the_user_and_only_of_that_user(client):
    other_id = fill_every_user_table(client, "omar")
    client.post("/api/logout")
    user_id = fill_every_user_table(client)
    other_rows = row_counts(client, other_id)
    empty_tables = [name for name, count in row_counts(client, user_id).items() if count == 0]
    assert empty_tables == []

    response = delete_account(client)

    assert response.status_code == 204
    assert set(row_counts(client, user_id).values()) == {0}
    assert row_counts(client, other_id) == other_rows


def test_delete_that_fails_at_the_end_keeps_every_row(client, monkeypatch):
    user_id = fill_every_user_table(client)
    rows = row_counts(client, user_id)

    def fail(db, user_id):
        raise RuntimeError("database stopped")

    monkeypatch.setattr(identity_service, "delete_user", fail)

    with (
        pytest.raises(RuntimeError, match="database stopped"),
        Session(client.app.state.engine) as db,
    ):
        account_service.delete_account(db, user_id)

    assert row_counts(client, user_id) == rows


def test_delete_ends_every_session(client):
    register_and_login(client)
    first_cookie = client.cookies.get("session")
    client.post("/api/login", json={"username": "nadia", "password": PASSWORD})
    second_cookie = client.cookies.get("session")

    assert delete_account(client).status_code == 204

    assert client.get("/api/session").json()["stage"] == ANONYMOUS
    for cookie in (first_cookie, second_cookie):
        client.cookies.clear()
        client.cookies.set("session", cookie)
        assert client.get("/api/enroll/next").status_code == 401


def test_cookie_of_a_deleted_user_never_opens_a_newer_account(client):
    register_and_login(client)
    old_cookie = client.cookies.get("session")
    delete_account(client)
    register_and_login(client)
    client.cookies.clear()
    client.cookies.set("session", old_cookie)

    assert client.get("/api/session").json()["stage"] == ANONYMOUS
    assert client.get("/api/enroll/next").status_code == 401


def test_delete_works_without_a_passed_typing_check(client):
    enroll_and_verify(client)
    client.post("/api/logout")
    client.post("/api/login", json={"username": "nadia", "password": PASSWORD})
    assert client.get("/api/session").json()["stage"] == "password_ok"

    assert delete_account(client).status_code == 204


def test_delete_needs_a_session(client):
    assert delete_account(client).status_code == 401


def test_wrong_password_keeps_the_account_and_the_session(client):
    register_and_login(client)

    response = delete_account(client, "wrong horse")

    assert response.status_code == 403
    assert response.json() == {"detail": "Wrong password"}
    assert client.get("/api/session").json()["stage"] == "password_ok"


def test_wrong_passwords_give_growing_waits_that_refuse_the_right_password(client):
    register_and_login(client)
    user_id = user_id_of(client)

    for wait_text in ("1 min", "5 min"):
        statuses = [delete_account(client, "wrong horse").status_code for _ in range(3)]
        refused = delete_account(client)

        assert statuses == [403, 403, 403]
        assert refused.status_code == 429
        assert refused.json() == {"detail": f"Too many tries. Try again in {wait_text}."}
        assert row_counts(client, user_id)["users"] == 1
        end_wait(client, user_id)

    assert delete_account(client).status_code == 204


def test_no_password_hash_is_checked_during_a_wait(client, monkeypatch):
    register_and_login(client)
    for _ in range(3):
        delete_account(client, "wrong horse")

    def refuse_hash(password_hash: str, password: str) -> bool:
        raise AssertionError("no hash during a wait")

    monkeypatch.setattr(identity_service, "password_matches", refuse_hash)

    assert delete_account(client).status_code == 429


def test_second_delete_at_the_same_time_is_401(client, monkeypatch):
    register_and_login(client)
    user_id = user_id_of(client)

    def delete_meanwhile(password_hash: str, password: str) -> bool:
        with Session(client.app.state.engine) as other:
            account_service.delete_account(other, user_id)

        return True

    monkeypatch.setattr(identity_service, "password_matches", delete_meanwhile)

    assert delete_account(client).status_code == 401


def test_typing_check_during_a_delete_is_401(client, monkeypatch):
    enroll_and_verify(client)
    client.post("/api/logout")
    client.post("/api/login", json={"username": "nadia", "password": PASSWORD})
    challenge = client.get("/api/challenge").json()

    def delete_meanwhile(db, user_id, digraphs) -> None:
        with Session(client.app.state.engine) as other:
            account_service.delete_account(other, user_id)

    monkeypatch.setattr(samples_service, "refuse_stored_timings", delete_meanwhile)

    response = client.post("/api/challenge", json=submission_for(challenge, seed=4))

    assert response.status_code == 401


def submit_enrollment(client):
    return client.post(
        "/api/enroll", json=submission_for(client.get("/api/enroll/next").json(), seed=4)
    )


def submit_check(client):
    return client.post(
        "/api/challenge", json=submission_for(client.get("/api/challenge").json(), seed=4)
    )


def change_tags(client):
    attempt_id = client.get("/api/attempts").json()[0]["id"]
    return client.put(f"/api/attempts/{attempt_id}/tags", json={"tags": ["laptop"]})


def change_setting(client):
    return client.patch("/api/adaptive/setting", json={"learn_from_verified": True})


@pytest.mark.parametrize(
    ("prepare", "send", "module", "step"),
    [
        (register_and_login, submit_enrollment, samples_service, "add_sample"),
        (enroll_and_verify, submit_check, samples_service, "save_sample"),
        (enroll_and_verify, change_tags, tags_service, "set_tags"),
        (enroll_and_verify, change_setting, identity_service, "set_learning_enabled"),
    ],
)
def test_change_that_is_running_during_a_delete_is_401_and_writes_nothing(
    client, monkeypatch, prepare, send, module, step
):
    prepare(client)
    user_id = user_id_of(client)
    original_step = getattr(module, step)

    def delete_first(*args, **kwargs):
        with Session(client.app.state.engine) as other:
            account_service.delete_account(other, user_id)

        return original_step(*args, **kwargs)

    monkeypatch.setattr(module, step, delete_first)

    assert send(client).status_code == 401
    assert set(row_counts(client, user_id).values()) == {0}


@pytest.mark.parametrize(
    ("send", "module", "step_before_lock"),
    [
        (change_tags, tags_service, "normalise_tag"),
        (submit_check, samples_service, "save_sample"),
        (submit_check, adaptive_service, "may_learn_check"),
    ],
)
def test_delete_never_waits_for_a_change_that_waits_for_the_delete(
    client, monkeypatch, send, module, step_before_lock
):
    if client.app.state.engine.dialect.name != "postgresql":
        pytest.skip("needs row locks")

    user_id = fill_every_user_table(client)
    original_step = getattr(module, step_before_lock)

    with ThreadPoolExecutor() as pool, Session(client.app.state.engine) as db:
        db.exec(text("SET LOCAL lock_timeout = '500ms'"))

        def lock_after_step(*args, **kwargs):
            result = original_step(*args, **kwargs)
            identity_service.lock_user(db, user_id)
            return result

        monkeypatch.setattr(module, step_before_lock, lock_after_step)
        change = pool.submit(send, client)
        wait_for_a_blocked_connection(client)
        account_service.delete_account(db, user_id)

    assert change.result().status_code == 401
    assert set(row_counts(client, user_id).values()) == {0}


def test_change_password_allows_sign_in_with_new_password_only(client):
    enroll_and_verify(client)

    assert change_password(client).status_code == 204

    client.post("/api/logout")
    assert (
        client.post("/api/login", json={"username": "nadia", "password": PASSWORD}).status_code
        == 401
    )
    assert (
        client.post("/api/login", json={"username": "nadia", "password": NEW_PASSWORD}).status_code
        == 200
    )


def test_change_password_ends_other_sessions_and_keeps_caller_verified(client):
    enroll_and_verify(client)
    changing_cookie = client.cookies.get("session")
    client.cookies.clear()
    client.post("/api/login", json={"username": "nadia", "password": PASSWORD})
    challenge = client.get("/api/challenge").json()
    assert (
        client.post("/api/challenge", json=submission_for(challenge, seed=2)).json()["status"]
        == "verified"
    )
    other_cookie = client.cookies.get("session")

    client.cookies.clear()
    client.cookies.set("session", changing_cookie)
    assert change_password(client).status_code == 204
    assert client.get("/api/session").json()["stage"] == "verified"
    assert client.get("/api/me").status_code == 200

    client.cookies.clear()
    client.cookies.set("session", other_cookie)
    assert client.get("/api/me").status_code == 401
    assert client.get("/api/session").json()["stage"] == ANONYMOUS


@pytest.mark.parametrize("use_public", [False, True])
def test_change_password_requires_verified_session(client, public_client, use_public):
    target_client = public_client if use_public else client
    assert change_password(target_client).status_code == 401

    enroll_and_verify(target_client)
    target_client.post("/api/logout")
    target_client.post("/api/login", json={"username": "nadia", "password": PASSWORD})
    assert target_client.get("/api/session").json()["stage"] == "password_ok"

    assert change_password(target_client).status_code == 401
    assert (
        target_client.post(
            "/api/login", json={"username": "nadia", "password": NEW_PASSWORD}
        ).status_code
        == 401
    )
    assert (
        target_client.post(
            "/api/login", json={"username": "nadia", "password": PASSWORD}
        ).status_code
        == 200
    )


def test_wrong_current_password_keeps_password_and_shares_wait_limit(client):
    enroll_and_verify(client)
    user_id = user_id_of(client)

    assert change_password(client, current_password="wrong horse").status_code == 403
    assert delete_account(client, "wrong horse").status_code == 403
    third = change_password(client, current_password="wrong horse")
    refused = change_password(client)

    assert third.status_code == 403
    assert third.json() == {"detail": "Wrong password"}
    assert refused.status_code == 429
    assert refused.json() == {"detail": "Too many tries. Try again in 1 min."}
    end_wait(client, user_id)

    client.post("/api/logout")
    assert (
        client.post("/api/login", json={"username": "nadia", "password": PASSWORD}).status_code
        == 200
    )


def test_two_wrong_tries_then_right_password_clears_try_count(client):
    enroll_and_verify(client)
    user_id = user_id_of(client)

    assert change_password(client, current_password="wrong horse").status_code == 403
    assert change_password(client, current_password="wrong horse").status_code == 403
    assert change_password(client).status_code == 204

    with Session(client.app.state.engine) as db:
        assert check_limits_service.stored_limit(db, user_id) == (0, None)

    assert (
        change_password(
            client, current_password=NEW_PASSWORD, new_password="third horse pw"
        ).status_code
        == 204
    )


@pytest.mark.parametrize("bad_password", ["tiny-pw", "x" * 129])
def test_invalid_new_password_is_422_counts_nothing_and_omits_passwords(client, bad_password):
    enroll_and_verify(client)
    user_id = user_id_of(client)

    response = change_password(client, new_password=bad_password)

    assert response.status_code == 422
    assert bad_password not in response.text
    assert PASSWORD not in response.text
    with Session(client.app.state.engine) as db:
        assert check_limits_service.stored_limit(db, user_id) == (0, None)


def test_change_password_during_ended_session_is_401_and_keeps_old_hash(client, monkeypatch):
    enroll_and_verify(client)
    user_id = user_id_of(client)
    with Session(client.app.state.engine) as db:
        old_hash = identity_service.get_user(db, user_id).password_hash
    original_hash_password = identity_service.hash_password

    def end_session_meanwhile(password: str) -> str:
        with Session(client.app.state.engine) as other:
            identity_service.next_session_version(other, user_id)

        return original_hash_password(password)

    monkeypatch.setattr(identity_service, "hash_password", end_session_meanwhile)

    assert change_password(client).status_code == 401
    with Session(client.app.state.engine) as db:
        assert identity_service.get_user(db, user_id).password_hash == old_hash
    assert (
        client.post("/api/login", json={"username": "nadia", "password": PASSWORD}).status_code
        == 200
    )
