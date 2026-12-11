from fastapi import Request
from fastapi.testclient import TestClient

from kinetype.web_session import (
    PasswordUserIdDep,
    VerifiedUserIdDep,
    clear_session,
    failed_attempts,
    issued_challenge_sentence,
    mark_verified,
    record_failed_attempt,
    remember_challenge_sentence,
    session_user_id,
    start_password_session,
)


def add_session_routes(client: TestClient) -> None:
    app = client.app

    @app.post("/test/login")
    def login(request: Request) -> None:
        start_password_session(request, user_id=7)

    @app.post("/test/verify")
    def verify(request: Request) -> None:
        mark_verified(request)

    @app.post("/test/logout")
    def logout(request: Request) -> None:
        clear_session(request)

    @app.post("/test/challenge/{sentence_id}")
    def challenge(request: Request, sentence_id: int) -> int | None:
        remember_challenge_sentence(request, sentence_id)
        return issued_challenge_sentence(request)

    @app.post("/test/fail")
    def fail(request: Request) -> int:
        return record_failed_attempt(request)

    @app.get("/test/failures")
    def failures(request: Request) -> int:
        return failed_attempts(request)

    @app.get("/test/user-id")
    def user_id_route(request: Request) -> int | None:
        return session_user_id(request)

    @app.get("/test/password")
    def password_route(user_id: PasswordUserIdDep) -> int:
        return user_id

    @app.get("/test/verified")
    def verified_route(user_id: VerifiedUserIdDep) -> int:
        return user_id


def test_anonymous_request_to_password_route_is_401(client):
    add_session_routes(client)

    assert client.get("/test/password").status_code == 401
    assert client.get("/test/verified").status_code == 401


def test_password_session_reaches_password_route_only(client):
    add_session_routes(client)
    client.post("/test/login")

    assert client.get("/test/password").json() == 7
    assert client.get("/test/verified").status_code == 401


def test_verified_session_reaches_both_routes_until_cleared(client):
    add_session_routes(client)
    client.post("/test/login")
    client.post("/test/verify")

    assert client.get("/test/password").json() == 7
    assert client.get("/test/verified").json() == 7

    client.post("/test/logout")

    assert client.get("/test/password").status_code == 401


def test_challenge_sentence_and_failed_attempts_are_remembered(client):
    add_session_routes(client)
    client.post("/test/login")

    assert client.post("/test/challenge/42").json() == 42
    assert client.get("/test/failures").json() == 0
    assert client.post("/test/fail").json() == 1
    assert client.post("/test/fail").json() == 2
    assert client.get("/test/failures").json() == 2


def test_new_password_session_resets_previous_state(client):
    add_session_routes(client)
    client.post("/test/login")
    client.post("/test/fail")
    client.post("/test/verify")
    client.post("/test/login")

    assert client.get("/test/failures").json() == 0
    assert client.get("/test/verified").status_code == 401


def test_session_user_id_is_none_until_login(client):
    add_session_routes(client)

    assert client.get("/test/user-id").json() is None

    client.post("/test/login")

    assert client.get("/test/user-id").json() == 7
