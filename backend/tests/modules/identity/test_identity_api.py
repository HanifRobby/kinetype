import json
import threading
import time
from base64 import b64encode
from concurrent.futures import ThreadPoolExecutor

from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from conftest import PASSWORD, register_and_enroll, register_and_login
from fastapi.testclient import TestClient
from itsdangerous import TimestampSigner
from sqlmodel import Session, select

from kinetype.app import create_app
from kinetype.modules.account import service as account_service
from kinetype.modules.enrollment import service as enrollment_service
from kinetype.modules.identity import service as identity_service
from kinetype.modules.identity.models import User
from kinetype.settings import Settings

ANONYMOUS_SESSION = {
    "stage": "anonymous",
    "username": None,
    "enrolled": False,
    "registration_requires_invite": False,
    "public": False,
    "consent_required": False,
}
WRONG_CREDENTIALS = {"detail": "Wrong username or password"}
INVALID_INVITE = {"detail": "A valid invite code is required"}


def configured_client(**settings) -> TestClient:
    return TestClient(create_app(Settings(secret_key="test", database_url="sqlite://", **settings)))


def test_register_starts_password_session_and_asks_for_enrollment(client):
    response = client.post("/api/register", json={"username": "nadia", "password": "correct horse"})

    assert response.status_code == 201
    assert response.json() == {"username": "nadia", "next": "enroll"}
    assert client.get("/api/session").json() == {
        "stage": "password_ok",
        "username": "nadia",
        "enrolled": False,
        "registration_requires_invite": False,
        "public": False,
        "consent_required": False,
    }


def test_registration_requires_invite_code_when_configured():
    with configured_client(invite_code="friends-only") as invite_client:
        response = invite_client.post(
            "/api/register", json={"username": "nadia", "password": "correct horse"}
        )

        assert response.status_code == 403
        assert response.json() == INVALID_INVITE
        assert invite_client.get("/api/session").json()["registration_requires_invite"] is True
        with Session(invite_client.app.state.engine) as db:
            assert db.exec(select(User)).all() == []


def test_registration_rejects_wrong_invite_code():
    with configured_client(invite_code="friends-only") as invite_client:
        response = invite_client.post(
            "/api/register",
            json={
                "username": "nadia",
                "password": "correct horse",
                "invite_code": "not-it",
            },
        )

        assert response.status_code == 403
        assert response.json() == INVALID_INVITE
        with Session(invite_client.app.state.engine) as db:
            assert db.exec(select(User)).all() == []


def test_wrong_invite_is_checked_before_registration(monkeypatch):
    def refuse_registration(*args, **kwargs):
        raise AssertionError("registration must not start")

    monkeypatch.setattr(identity_service, "register_user", refuse_registration)

    with configured_client(invite_code="friends-only") as invite_client:
        response = invite_client.post(
            "/api/register",
            json={
                "username": "nadia",
                "password": "correct horse",
                "invite_code": "not-it",
            },
        )

    assert response.status_code == 403


def test_invite_code_is_limited():
    with configured_client(invite_code="friends-only") as invite_client:
        response = invite_client.post(
            "/api/register",
            json={
                "username": "nadia",
                "password": "correct horse",
                "invite_code": "x" * 129,
            },
        )

    assert response.status_code == 422


def test_registration_accepts_matching_invite_code():
    with configured_client(invite_code="friends-only") as invite_client:
        response = invite_client.post(
            "/api/register",
            json={
                "username": "nadia",
                "password": "correct horse",
                "invite_code": "friends-only",
            },
        )

        assert response.status_code == 201
        assert response.json() == {"username": "nadia", "next": "enroll"}


def test_register_rejects_taken_username(client):
    register_and_login(client)

    response = client.post("/api/register", json={"username": "nadia", "password": "other pass"})

    assert response.status_code == 409


def test_register_rejects_invalid_credentials(client):
    response = client.post("/api/register", json={"username": "No", "password": "short"})

    assert response.status_code == 422


def test_anonymous_session(client):
    assert client.get("/api/session").json() == ANONYMOUS_SESSION


def test_login_with_correct_password_asks_for_enrollment(client):
    register_and_login(client)
    client.post("/api/logout")

    response = client.post("/api/login", json={"username": "nadia", "password": "correct horse"})

    assert response.status_code == 200
    assert response.json() == {"username": "nadia", "next": "enroll"}
    assert client.get("/api/session").json()["stage"] == "password_ok"


def test_login_with_wrong_password_is_401_and_session_stays_anonymous(client):
    register_and_login(client)
    client.post("/api/logout")

    response = client.post("/api/login", json={"username": "nadia", "password": "wrong horse"})

    assert response.status_code == 401
    assert response.json() == WRONG_CREDENTIALS
    assert client.get("/api/session").json() == ANONYMOUS_SESSION


def test_login_with_unknown_username_is_401(client):
    response = client.post("/api/login", json={"username": "ghost", "password": "correct horse"})

    assert response.status_code == 401
    assert response.json() == WRONG_CREDENTIALS
    assert client.get("/api/session").json() == ANONYMOUS_SESSION


def test_logout_clears_session(client):
    register_and_login(client)

    response = client.post("/api/logout")

    assert response.status_code == 204
    assert client.get("/api/session").json() == ANONYMOUS_SESSION


def test_sign_out_of_a_verified_session_ends_every_session(client):
    register_and_enroll(client)
    older_cookie = client.cookies.get("session")

    client.post("/api/logout")
    client.cookies.clear()
    client.cookies.set("session", older_cookie)

    assert client.get("/api/enroll/next").status_code == 401
    assert client.get("/api/session").json() == ANONYMOUS_SESSION


def test_sign_out_while_the_account_is_deleted_is_a_normal_sign_out(client, monkeypatch):
    register_and_enroll(client)
    end_sessions = identity_service.next_session_version

    def delete_first(db, user_id):
        with Session(client.app.state.engine) as other:
            account_service.delete_account(other, user_id)

        end_sessions(db, user_id)

    monkeypatch.setattr(identity_service, "next_session_version", delete_first)

    assert client.post("/api/logout").status_code == 204
    assert client.get("/api/session").json() == ANONYMOUS_SESSION


def test_sign_out_before_the_typing_check_keeps_other_sessions(client):
    register_and_enroll(client)
    verified_cookie = client.cookies.get("session")
    client.post("/api/login", json={"username": "nadia", "password": PASSWORD})
    assert client.get("/api/session").json()["stage"] == "password_ok"

    assert client.post("/api/logout").status_code == 204

    assert client.get("/api/session").json() == ANONYMOUS_SESSION
    client.cookies.clear()
    client.cookies.set("session", verified_cookie)
    assert client.get("/api/session").json()["stage"] == "verified"


def test_new_sign_in_keeps_other_sessions(client):
    register_and_login(client)
    first_cookie = client.cookies.get("session")

    client.post("/api/login", json={"username": "nadia", "password": "correct horse"})
    client.cookies.clear()
    client.cookies.set("session", first_cookie)

    assert client.get("/api/enroll/next").status_code == 200


def test_cookie_without_a_session_version_is_401(client):
    register_and_login(client)
    data = {"stage": "password_ok", "user_id": 1}
    cookie = TimestampSigner("test").sign(b64encode(json.dumps(data).encode())).decode()
    client.cookies.clear()
    client.cookies.set("session", cookie)

    assert client.get("/api/enroll/next").status_code == 401


def test_cookie_of_deleted_user_is_401(client):
    register_and_login(client)
    with Session(client.app.state.engine) as db:
        identity_service.delete_user(db, 1)

    assert client.get("/api/challenge").status_code == 401
    assert client.get("/api/enroll/next").status_code == 401
    assert client.post("/api/logout").status_code == 204


def test_password_hash_is_never_plain_text(client):
    register_and_login(client)

    with Session(client.app.state.engine) as db:
        user = db.exec(select(User).where(User.username == "nadia")).one()

    assert user.password_hash.startswith("$argon2")
    assert "correct horse" not in user.password_hash
    assert user.created_at.tzinfo is not None


def test_session_of_deleted_user_becomes_anonymous(client):
    register_and_login(client)
    with Session(client.app.state.engine) as db:
        db.delete(db.exec(select(User).where(User.username == "nadia")).one())
        db.commit()

    assert client.get("/api/session").json() == ANONYMOUS_SESSION
    assert client.get("/api/session").json() == ANONYMOUS_SESSION


def test_find_user_by_username_returns_the_user_or_nothing(client):
    register_and_login(client)

    with Session(client.app.state.engine) as db:
        found = identity_service.find_user_by_username(db, "nadia")
        missing = identity_service.find_user_by_username(db, "omar")

    assert found is not None
    assert found.username == "nadia"
    assert missing is None


def test_learning_setting_is_off_by_default_and_can_be_toggled(client):
    register_and_login(client)

    with Session(client.app.state.engine) as db:
        user = identity_service.find_user_by_username(db, "nadia")
        assert user is not None
        assert user.learn_from_verified is False

        updated = identity_service.set_learning_enabled(db, user.id, True)
        assert updated is True
        assert identity_service.get_user(db, user.id).learn_from_verified is True

        updated = identity_service.set_learning_enabled(db, user.id, False)
        assert updated is False
        assert identity_service.get_user(db, user.id).learn_from_verified is False


class CountingHasher:
    def __init__(self, pause_s: float = 0) -> None:
        self.pause_s = pause_s
        self.calls = 0
        self.running = 0
        self.peak = 0
        self.lock = threading.Lock()

    def work(self) -> None:
        with self.lock:
            self.calls += 1
            self.running += 1
            self.peak = max(self.peak, self.running)
        time.sleep(self.pause_s)
        with self.lock:
            self.running -= 1

    def hash(self, password: str) -> str:
        self.work()
        return "hashed"

    def verify(self, password_hash: str, password: str) -> bool:
        self.work()
        raise VerifyMismatchError

    def check_needs_rehash(self, password_hash: str) -> bool:
        return False


def test_login_with_unknown_username_does_the_same_hash_work(client, monkeypatch):
    hasher = CountingHasher()
    monkeypatch.setattr(identity_service, "password_hasher", hasher)

    with Session(client.app.state.engine) as db:
        assert identity_service.authenticate(db, "ghost", "correct horse") is None

    assert hasher.calls == 1


def test_password_hashing_runs_at_most_a_few_at_a_time(monkeypatch):
    hasher = CountingHasher(pause_s=0.05)
    monkeypatch.setattr(identity_service, "password_hasher", hasher)

    with ThreadPoolExecutor(max_workers=8) as pool:
        list(pool.map(identity_service.hash_password, ["correct horse"] * 8))

    assert hasher.peak == identity_service.PASSWORD_HASH_SLOTS


def test_sign_in_renews_an_older_password_hash(client):
    register_and_login(client)
    older_hash = PasswordHasher(time_cost=1, memory_cost=8, parallelism=1).hash(PASSWORD)
    with Session(client.app.state.engine) as db:
        identity_service.get_user(db, 1).password_hash = older_hash
        db.commit()

    response = client.post("/api/login", json={"username": "nadia", "password": PASSWORD})

    assert response.status_code == 200
    assert client.get("/api/session").json()["stage"] == "password_ok"
    with Session(client.app.state.engine) as db:
        renewed_hash = identity_service.get_user(db, 1).password_hash

    assert renewed_hash != older_hash
    assert identity_service.password_matches(renewed_hash, PASSWORD)


def test_session_version_never_repeats_when_sessions_end_at_the_same_time(client):
    register_and_login(client)
    engine = client.app.state.engine
    with Session(engine) as first, Session(engine) as second:
        user = identity_service.get_user(first, 1)
        assert user.session_version == 0
        identity_service.next_session_version(second, 1)
        identity_service.next_session_version(second, 1)

        identity_service.next_session_version(first, 1)

        assert identity_service.get_user(first, 1).session_version == 3


def test_request_in_flight_during_sign_out_gives_no_valid_cookie(client, monkeypatch):
    register_and_login(client)
    signed_in_cookie = client.cookies.get("session")
    next_step = enrollment_service.next_step

    def sign_out_meanwhile(db, user_id):
        with Session(client.app.state.engine) as other:
            identity_service.next_session_version(other, user_id)

        return next_step(db, user_id)

    monkeypatch.setattr(enrollment_service, "next_step", sign_out_meanwhile)
    assert client.get("/api/enroll/next").status_code == 200
    cookies = {signed_in_cookie, client.cookies.get("session")}
    monkeypatch.undo()

    for cookie in cookies:
        client.cookies.clear()
        client.cookies.set("session", cookie)
        assert client.get("/api/enroll/next").status_code == 401
