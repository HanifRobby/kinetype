import time
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta

import pytest
from conftest import PASSWORD, enroll_and_verify, register_and_login, submission_for, user_id_of
from sqlalchemy import Table, text
from sqlmodel import Session, SQLModel, col, func, select, update

from kinetype.database import utc_now
from kinetype.modules.account import service as account_service
from kinetype.modules.adaptive import service as adaptive_service
from kinetype.modules.check_limits.models import CheckLimit
from kinetype.modules.identity import service as identity_service
from kinetype.modules.samples import service as samples_service
from kinetype.modules.tags import service as tags_service

ANONYMOUS = "anonymous"
TABLES_WITHOUT_USER_REFERENCE = {"users", "sentences"}


def user_tables() -> dict[str, Table]:
    return {
        table.name: table
        for table in SQLModel.metadata.sorted_tables
        if any(key.column.table.name == "users" for key in table.foreign_keys)
    }


def row_counts(client, user_id: int) -> dict[str, int]:
    with Session(client.app.state.engine) as db:
        counts = {
            name: db.exec(
                select(func.count()).select_from(table).where(table.c.user_id == user_id)
            ).one()
            for name, table in user_tables().items()
        }
        counts["users"] = int(identity_service.find_user(db, user_id) is not None)

    return counts


def fill_every_user_table(client, username: str = "nadia") -> int:
    enroll_and_verify(client, username)
    client.patch("/api/adaptive/setting", json={"learn_from_verified": True})
    challenge = client.get("/api/challenge").json()
    outcome = client.post("/api/challenge", json=submission_for(challenge, seed=3)).json()
    client.put(f"/api/attempts/{outcome['attempt_id']}/tags", json={"tags": ["tired"]})
    return user_id_of(client, username)


def delete_account(client, password: str = PASSWORD):
    return client.post("/api/account/delete", json={"password": password})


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


def wait_for_a_blocked_connection(client) -> None:
    blocked_connections = text(
        "SELECT count(*) FROM pg_stat_activity "
        "WHERE datname = current_database() AND wait_event_type = 'Lock'"
    )
    for _ in range(100):
        with client.app.state.engine.connect() as connection:
            blocked = connection.scalar(blocked_connections)

        if blocked:
            return

        time.sleep(0.05)

    pytest.fail("no connection waits for the delete")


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
