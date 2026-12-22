from collections.abc import Iterator
from datetime import datetime, timedelta

import pytest
from conftest import PASSWORD, RHYTHM_MS, enroll_one, submission_for
from fastapi.testclient import TestClient
from sqlmodel import Session, select

from kinetype.app import create_app
from kinetype.database import utc_now
from kinetype.modules.challenge.models import Attempt
from kinetype.modules.identity import service as identity_service
from kinetype.modules.keystrokes.verifier import DEFAULT_VERIFIER_SETTINGS
from kinetype.modules.samples.models import Sample
from kinetype.settings import Settings

PUBLIC_KEY = "k3Jq9vT2mX7pL4wZ8rN1bC6yH5dF0gSa"


@pytest.fixture
def public_client(database_url: str) -> Iterator[TestClient]:
    app = create_app(
        Settings(
            secret_key=PUBLIC_KEY,
            database_url=database_url,
            public=True,
            invite_code="friends-only",
        )
    )
    with TestClient(app, base_url="https://testserver") as test_client:
        yield test_client


def enroll_and_sign_in_again(client: TestClient, username: str = "nadia") -> None:
    registration = client.post(
        "/api/register",
        json={
            "username": username,
            "password": PASSWORD,
            "invite_code": "friends-only",
            "consent": True,
        },
    )
    assert registration.status_code == 201
    for seed in range(DEFAULT_VERIFIER_SETTINGS.enrollment_samples):
        enroll_one(client, seed)
    client.post("/api/logout")
    client.post("/api/login", json={"username": username, "password": PASSWORD})


def post_challenge(client: TestClient, seed: int, rhythm_ms: float = RHYTHM_MS) -> dict:
    challenge = client.get("/api/challenge").json()
    return client.post("/api/challenge", json=submission_for(challenge, seed, rhythm_ms)).json()


@pytest.mark.parametrize("path", ["/docs", "/redoc", "/openapi.json"])
def test_api_docs_are_off(public_client, path):
    assert public_client.get(path).status_code == 404


def test_api_docs_stay_on_for_local_use(client):
    assert client.get("/openapi.json").status_code == 200


def test_session_cookie_is_secure_even_when_the_server_sees_http(public_client):
    response = public_client.post(
        "http://testserver/api/register",
        json={
            "username": "nadia",
            "password": PASSWORD,
            "invite_code": "friends-only",
            "consent": True,
        },
    )

    assert "secure" in response.headers["set-cookie"].lower()


@pytest.mark.parametrize("consent", [{}, {"consent": False}])
def test_sign_up_without_consent_is_refused_before_any_hash(public_client, monkeypatch, consent):
    def refuse_hash(password: str) -> str:
        raise AssertionError("no hash before consent")

    monkeypatch.setattr(identity_service, "hash_password", refuse_hash)

    response = public_client.post(
        "/api/register",
        json={
            "username": "nadia",
            "password": PASSWORD,
            "invite_code": "friends-only",
            **consent,
        },
    )

    assert response.status_code == 400
    assert response.json() == {"detail": "Agree to the stored data to create an account"}


def test_sign_up_with_a_wrong_invite_is_refused_before_the_consent_check(public_client):
    response = public_client.post(
        "/api/register",
        json={"username": "nadia", "password": PASSWORD, "invite_code": "not-it"},
    )

    assert response.status_code == 403


def test_session_says_that_the_server_is_public(public_client):
    assert public_client.get("/api/session").json()["public"] is True
    enroll_and_sign_in_again(public_client)

    assert public_client.get("/api/session").json()["public"] is True


def test_password_only_session_gets_the_verdict_without_details(public_client):
    enroll_and_sign_in_again(public_client)

    outcome = post_challenge(public_client, 1, 2 * RHYTHM_MS)

    assert outcome["status"] == "rejected"
    assert outcome["attempts_left"] == 2
    assert outcome["wait_seconds"] == 0
    assert outcome["result"] is None
    assert isinstance(outcome["attempt_id"], int)

    verified = post_challenge(public_client, 2)
    rejected_details = public_client.get(f"/api/attempts/{outcome['attempt_id']}").json()

    assert verified["status"] == "verified"
    assert verified["result"]["score"] >= verified["result"]["threshold"]
    assert rejected_details["accepted"] is False
    assert rejected_details["pairs"]


def test_lock_out_hides_details(public_client):
    enroll_and_sign_in_again(public_client)

    outcomes = [post_challenge(public_client, seed, 2 * RHYTHM_MS) for seed in range(3)]

    assert outcomes[-1]["status"] == "locked_out"
    assert outcomes[-1]["wait_seconds"] == 60
    assert [outcome["result"] for outcome in outcomes] == [None, None, None]


def test_local_use_keeps_details_for_password_only_session(client):
    enroll_and_sign_in_again(client)

    outcome = post_challenge(client, 1, 2 * RHYTHM_MS)

    assert outcome["result"]["score"] < outcome["result"]["threshold"]
    assert outcome["attempt_id"] == outcome["result"]["id"]


PASSWORD_SESSION_ROUTES = {
    ("GET", "/api/health"),
    ("POST", "/api/register"),
    ("POST", "/api/login"),
    ("POST", "/api/logout"),
    ("GET", "/api/session"),
    ("GET", "/api/enroll/next"),
    ("POST", "/api/enroll"),
    ("GET", "/api/challenge"),
    ("POST", "/api/challenge"),
    ("POST", "/api/account/delete"),
}


def test_every_other_route_refuses_a_password_only_session(public_client):
    enroll_and_sign_in_again(public_client)
    attempt_id = post_challenge(public_client, 1, 2 * RHYTHM_MS)["attempt_id"]
    paths = create_app(Settings(secret_key="test")).openapi()["paths"]
    routes = {(method.upper(), path) for path, methods in paths.items() for method in methods}

    statuses = {
        (method, path): public_client.request(
            method, path.format(attempt_id=attempt_id, sample_id=1), json={}
        ).status_code
        for method, path in routes - PASSWORD_SESSION_ROUTES
    }

    assert routes >= PASSWORD_SESSION_ROUTES
    assert ("GET", "/api/inspect/attempts/{attempt_id}") in statuses
    assert set(statuses.values()) == {401}


def store_checks(client: TestClient, count: int, created_at: datetime) -> None:
    with Session(client.app.state.engine) as db:
        attempt = db.exec(select(Attempt)).first()
        sample = db.get_one(Sample, attempt.sample_id)
        samples = [Sample(**sample.model_dump(exclude={"id"})) for _ in range(count)]
        db.add_all(samples)
        db.flush()
        db.add_all(
            Attempt(
                **attempt.model_dump(exclude={"id", "sample_id", "created_at"}),
                sample_id=copy.id,
                created_at=created_at,
            )
            for copy in samples
        )
        db.commit()


CHECK_PATHS = ["/api/challenge", "/api/someone-else"]


@pytest.mark.parametrize("path", CHECK_PATHS)
def test_an_account_can_save_500_checks_in_24_hours(public_client, path):
    enroll_and_sign_in_again(public_client)
    post_challenge(public_client, 1)
    store_checks(public_client, 498, utc_now() - timedelta(hours=20, minutes=30))
    step = public_client.get(path).json()

    last = public_client.post(path, json=submission_for(step, 2))
    refused = [public_client.get(check_path) for check_path in CHECK_PATHS]
    refused += [
        public_client.post(check_path, json=submission_for(step, 3)) for check_path in CHECK_PATHS
    ]

    assert last.status_code == 200
    assert last.json()["result"] is not None
    assert {response.status_code for response in refused} == {429}
    assert {response.json()["detail"] for response in refused} == {
        "This account saved 500 checks in 24 hours. Try again in 3 h 30 min."
    }


@pytest.mark.parametrize("path", CHECK_PATHS)
def test_checks_older_than_24_hours_do_not_count(public_client, path):
    enroll_and_sign_in_again(public_client)
    post_challenge(public_client, 1)
    store_checks(public_client, 500, utc_now() - timedelta(hours=24, minutes=1))
    step = public_client.get(path).json()

    assert public_client.post(path, json=submission_for(step, 2)).status_code == 200


def test_local_use_has_no_daily_limit(client):
    enroll_and_sign_in_again(client)
    post_challenge(client, 1)
    store_checks(client, 500, utc_now())

    for path in CHECK_PATHS:
        step = client.get(path).json()
        assert client.post(path, json=submission_for(step, 2)).status_code == 200


def test_checks_of_another_account_do_not_count(public_client):
    enroll_and_sign_in_again(public_client)
    post_challenge(public_client, 1)
    store_checks(public_client, 500, utc_now())
    public_client.post("/api/logout")
    enroll_and_sign_in_again(public_client, "omar")

    assert public_client.get("/api/challenge").status_code == 200
