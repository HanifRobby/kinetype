from conftest import register_and_login
from sqlmodel import Session, select

from kinetype.modules.identity import service as identity_service
from kinetype.modules.identity.models import User

ANONYMOUS_SESSION = {"stage": "anonymous", "username": None, "enrolled": False}
WRONG_CREDENTIALS = {"detail": "Wrong username or password"}


def test_register_starts_password_session_and_asks_for_enrollment(client):
    response = client.post("/api/register", json={"username": "nadia", "password": "correct horse"})

    assert response.status_code == 201
    assert response.json() == {"username": "nadia", "next": "enroll"}
    assert client.get("/api/session").json() == {
        "stage": "password_ok",
        "username": "nadia",
        "enrolled": False,
    }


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
