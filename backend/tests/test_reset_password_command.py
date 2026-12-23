from collections.abc import Iterator
from contextlib import contextmanager

from conftest import (
    INVITE_CODE,
    PASSWORD,
    PUBLIC_KEY,
    enroll_and_verify,
    fill_every_user_table,
    register_and_login,
    row_counts,
    submission_for,
)
from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlmodel import Session, func, select

from kinetype.app import create_app
from kinetype.database import build_engine
from kinetype.modules.check_limits import service as check_limits_service
from kinetype.modules.identity import service as identity_service
from kinetype.modules.identity.models import User
from kinetype.reset_password import main
from kinetype.settings import Settings, get_settings


@contextmanager
def open_client(database_url: str, *, public: bool = False) -> Iterator[TestClient]:
    settings = (
        Settings(
            secret_key=PUBLIC_KEY,
            database_url=database_url,
            public=True,
            invite_code=INVITE_CODE,
        )
        if public
        else Settings(secret_key="test", database_url=database_url)
    )
    app = create_app(settings)
    base_url = "https://testserver" if public else "http://testserver"
    with TestClient(app, base_url=base_url) as test_client:
        yield test_client


def parse_password(output: str, username: str = "nadia") -> str:
    prefix = f"New password for '{username}': "
    lines = output.splitlines()
    assert len(lines) == 2
    assert lines[0].startswith(prefix)
    assert lines[1] == (
        "All sessions of this user are ended. After the typing check, "
        "they can choose their own password in Settings."
    )
    password = lines[0].removeprefix(prefix)
    assert password
    return password


def test_printed_password_signs_in_and_old_password_gives_401(command_database_url, capsys):
    with open_client(command_database_url) as client:
        register_and_login(client)
        client.post("/api/logout")

        assert main(["nadia"]) == 0
        new_password = parse_password(capsys.readouterr().out)

        assert (
            client.post("/api/login", json={"username": "nadia", "password": PASSWORD}).status_code
            == 401
        )
        assert (
            client.post(
                "/api/login", json={"username": "nadia", "password": new_password}
            ).status_code
            == 200
        )


def test_verified_session_gets_401_after_reset(command_database_url):
    with open_client(command_database_url) as client:
        enroll_and_verify(client)
        assert client.get("/api/me").status_code == 200

        assert main(["nadia"]) == 0

        assert client.get("/api/me").status_code == 401
        assert client.get("/api/session").json()["stage"] == "anonymous"


def test_new_session_is_only_at_password_stage(command_database_url, capsys):
    with open_client(command_database_url) as client:
        enroll_and_verify(client)
        client.post("/api/logout")

        assert main(["nadia"]) == 0
        new_password = parse_password(capsys.readouterr().out)

        login = client.post("/api/login", json={"username": "nadia", "password": new_password})
        assert login.status_code == 200
        assert login.json()["next"] == "challenge"
        assert client.get("/api/session").json()["stage"] == "password_ok"
        assert client.get("/api/me").status_code == 401

        challenge = client.get("/api/challenge").json()
        outcome = client.post("/api/challenge", json=submission_for(challenge, seed=4))
        assert outcome.json()["status"] == "verified"
        assert client.get("/api/me").status_code == 200


def test_profile_checks_tags_learning_and_wait_are_unchanged(command_database_url):
    with open_client(command_database_url) as client:
        user_id = fill_every_user_table(client)
        for _ in range(3):
            response = client.post(
                "/api/account/password",
                json={"current_password": "wrong horse", "new_password": "new correct horse"},
            )
            assert response.status_code == 403

        counts_before = row_counts(client, user_id)
        assert all(count > 0 for count in counts_before.values())
        with Session(client.app.state.engine) as db:
            user_before = identity_service.get_user(db, user_id)
            threshold_before = user_before.threshold
            learn_before = user_before.learn_from_verified
            limit_before = check_limits_service.stored_limit(db, user_id)

        assert threshold_before is not None
        assert learn_before is True
        assert limit_before[0] == 3
        assert limit_before[1] is not None

        assert main(["nadia"]) == 0

        assert row_counts(client, user_id) == counts_before
        with Session(client.app.state.engine) as db:
            user_after = identity_service.get_user(db, user_id)
            assert user_after.threshold == threshold_before
            assert user_after.learn_from_verified is learn_before
            assert check_limits_service.stored_limit(db, user_id) == limit_before


def test_other_user_is_unchanged(command_database_url):
    with open_client(command_database_url) as client:
        enroll_and_verify(client, "omar")
        omar_cookie = client.cookies.get("session")
        client.cookies.clear()
        register_and_login(client, "nadia")

        assert main(["nadia"]) == 0

        client.cookies.clear()
        client.cookies.set("session", omar_cookie)
        assert client.get("/api/me").status_code == 200
        client.post("/api/logout")
        assert (
            client.post("/api/login", json={"username": "omar", "password": PASSWORD}).status_code
            == 200
        )


def test_unknown_username_exits_with_error_and_creates_no_user(command_database_url, capsys):
    assert main(["nadia"]) == 1

    captured = capsys.readouterr()
    assert captured.out == ""
    assert captured.err.strip() == "No user 'nadia'."
    engine = build_engine(command_database_url)
    try:
        with Session(engine) as db:
            assert db.exec(select(func.count()).select_from(User)).one() == 0
    finally:
        engine.dispose()


def test_works_in_public_mode(command_database_url, monkeypatch, capsys):
    monkeypatch.setenv("KINETYPE_PUBLIC", "true")
    monkeypatch.setenv("KINETYPE_SECRET_KEY", PUBLIC_KEY)
    monkeypatch.setenv("KINETYPE_INVITE_CODE", INVITE_CODE)
    get_settings.cache_clear()

    with open_client(command_database_url, public=True) as client:
        register_and_login(client)
        client.post("/api/logout")

        assert main(["nadia"]) == 0
        new_password = parse_password(capsys.readouterr().out)

        assert (
            client.post("/api/login", json={"username": "nadia", "password": PASSWORD}).status_code
            == 401
        )
        assert (
            client.post(
                "/api/login", json={"username": "nadia", "password": new_password}
            ).status_code
            == 200
        )


def test_refuses_to_run_on_a_newer_database(command_database_url, capsys):
    with open_client(command_database_url) as client:
        register_and_login(client)
        engine = build_engine(command_database_url)
        try:
            with engine.begin() as connection:
                connection.execute(
                    text("UPDATE alembic_version SET version_num = '9999_newer_app'")
                )
        finally:
            engine.dispose()

        capsys.readouterr()
        assert main(["nadia"]) == 1
        captured = capsys.readouterr()
        assert captured.out == ""
        assert (
            captured.err.strip()
            == "The password is not changed in a database from a newer version."
        )
        assert (
            client.post("/api/login", json={"username": "nadia", "password": PASSWORD}).status_code
            == 200
        )


def test_two_resets_give_different_passwords_and_omit_password_from_stderr(
    command_database_url, capsys
):
    with open_client(command_database_url) as client:
        register_and_login(client)
        capsys.readouterr()

        assert main(["nadia"]) == 0
        first = capsys.readouterr()
        first_password = parse_password(first.out)
        assert first.err == ""
        assert first_password not in first.err

        assert main(["nadia"]) == 0
        second = capsys.readouterr()
        second_password = parse_password(second.out)
        assert second.err == ""
        assert second_password not in second.err
        assert first_password != second_password
