import pytest
from conftest import (
    INVITE_CODE,
    PASSWORD,
    RHYTHM_MS,
    enroll_and_verify,
    enroll_one,
    register_and_login,
    submission_for,
    user_id_of,
)
from sqlmodel import Session

from kinetype.modules.identity import service as identity_service
from kinetype.modules.identity.consent import CONSENT_VERSION
from kinetype.modules.keystrokes.verifier import DEFAULT_VERIFIER_SETTINGS

REFUSAL = "Agree to the stored data first"


def forget_consent(client) -> None:
    with Session(client.app.state.engine) as db:
        user = identity_service.get_user(db, user_id_of(client))
        user.consented_at = None
        user.consent_version = None
        db.add(user)
        db.commit()


def stored_consent(client) -> tuple:
    with Session(client.app.state.engine) as db:
        user = identity_service.get_user(db, user_id_of(client))
        return user.consented_at, user.consent_version


def sign_in(client) -> None:
    client.post("/api/login", json={"username": "nadia", "password": PASSWORD})


def agree(client, version: str = CONSENT_VERSION):
    return client.post("/api/consent", json={"consent_version": version})


def test_sign_up_saves_the_agreed_version(public_client):
    register_and_login(public_client)

    consented_at, version = stored_consent(public_client)

    assert consented_at is not None
    assert version == CONSENT_VERSION
    assert public_client.get("/api/session").json()["consent_required"] is False


def test_local_use_stores_no_consent_and_never_asks(client):
    client.post(
        "/api/register",
        json={"username": "nadia", "password": PASSWORD, "invite_code": INVITE_CODE},
    )

    assert stored_consent(client) == (None, None)
    assert client.get("/api/session").json()["consent_required"] is False
    enroll_one(client, 0)


def test_old_account_cannot_store_enrollment_samples_until_it_agrees(public_client):
    register_and_login(public_client)
    forget_consent(public_client)
    step = public_client.get("/api/enroll/next").json()

    refused = public_client.post("/api/enroll", json=submission_for(step, 0))

    assert public_client.get("/api/session").json()["consent_required"] is True
    assert (refused.status_code, refused.json()) == (403, {"detail": REFUSAL})
    assert agree(public_client).status_code == 204
    assert public_client.get("/api/session").json()["consent_required"] is False
    assert public_client.post("/api/enroll", json=submission_for(step, 0)).status_code == 200


@pytest.mark.parametrize("path", ["/api/challenge", "/api/someone-else"])
def test_old_account_cannot_store_checks_until_it_agrees(public_client, path):
    enroll_and_verify(public_client)
    step = public_client.get(path).json()
    forget_consent(public_client)

    refused = [
        public_client.get(path),
        public_client.post(path, json=submission_for(step, 3)),
    ]

    assert [response.status_code for response in refused] == [403, 403]
    assert {response.json()["detail"] for response in refused} == {REFUSAL}
    agree(public_client)
    assert public_client.post(path, json=submission_for(step, 3)).status_code == 200


def test_an_older_agreed_version_is_asked_again(public_client):
    register_and_login(public_client)
    with Session(public_client.app.state.engine) as db:
        user = identity_service.get_user(db, user_id_of(public_client))
        user.consent_version = "2020-01-01"
        db.add(user)
        db.commit()

    assert public_client.get("/api/session").json()["consent_required"] is True


def test_agreeing_again_keeps_the_first_time(public_client):
    register_and_login(public_client)
    first = stored_consent(public_client)

    assert agree(public_client).status_code == 204

    assert stored_consent(public_client) == first


def test_agreeing_to_an_old_text_is_refused(public_client):
    register_and_login(public_client)
    forget_consent(public_client)

    response = agree(public_client, "2020-01-01")

    assert response.status_code == 400
    assert "Reload the page" in response.json()["detail"]
    assert stored_consent(public_client) == (None, None)


def test_old_account_can_sign_out_and_delete_itself_without_agreeing(public_client):
    enroll_and_verify(public_client)
    forget_consent(public_client)

    assert public_client.post("/api/logout").status_code == 204
    sign_in(public_client)
    response = public_client.post("/api/account/delete", json={"password": PASSWORD})

    assert response.status_code == 204


def test_old_account_that_is_not_enrolled_can_delete_itself(public_client):
    register_and_login(public_client)
    forget_consent(public_client)

    response = public_client.post("/api/account/delete", json={"password": PASSWORD})

    assert response.status_code == 204


def test_download_contains_the_agreement(public_client):
    enroll_and_verify(public_client)

    user = public_client.get("/api/export.json").json()["user"]

    assert user["consent_version"] == CONSENT_VERSION
    assert user["consented_at"]


def test_download_for_local_use_has_empty_agreement(client):
    for_seed = range(DEFAULT_VERIFIER_SETTINGS.enrollment_samples)
    client.post("/api/register", json={"username": "nadia", "password": PASSWORD})
    for seed in for_seed:
        enroll_one(client, seed)
    sign_in(client)
    challenge = client.get("/api/challenge").json()
    client.post("/api/challenge", json=submission_for(challenge, 1, RHYTHM_MS))

    user = client.get("/api/export.json").json()["user"]

    assert (user["consented_at"], user["consent_version"]) == (None, None)
