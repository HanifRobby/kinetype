import pytest
from conftest import RHYTHM_MS, register_and_enroll, submission_for

SIBLING = {"Origin": "https://other.example.test", "Sec-Fetch-Site": "same-site"}


def learn_one_check(client) -> None:
    register_and_enroll(client)
    client.patch("/api/adaptive/setting", json={"learn_from_verified": True})
    challenge = client.get("/api/challenge").json()
    client.post("/api/challenge", json=submission_for(challenge, 21, RHYTHM_MS))
    assert client.get("/api/adaptive").json()["learned_count"] == 1


@pytest.mark.parametrize(
    "headers",
    [
        SIBLING,
        {"Origin": "https://other.example.test", "Sec-Fetch-Site": "cross-site"},
        {"Origin": "https://other.example.test"},
        {"Origin": "http://testserver:8080"},
        {"Origin": "null"},
    ],
)
def test_unsafe_request_from_another_origin_is_refused(client, headers):
    learn_one_check(client)

    response = client.post(
        "/api/adaptive/reset",
        headers=headers | {"Content-Type": "application/x-www-form-urlencoded"},
    )

    assert response.status_code == 403
    assert client.get("/api/adaptive").json()["learned_count"] == 1


@pytest.mark.parametrize(
    "headers",
    [
        {},
        {"Origin": "http://testserver", "Sec-Fetch-Site": "same-origin"},
        {"Origin": "http://localhost:5173", "Sec-Fetch-Site": "same-origin"},
        {"Origin": "http://testserver"},
        {"Origin": "https://testserver"},
        {"Sec-Fetch-Site": "none"},
    ],
)
def test_unsafe_request_from_the_app_itself_is_allowed(client, headers):
    learn_one_check(client)

    response = client.post("/api/adaptive/reset", headers=headers)

    assert response.status_code == 200
    assert client.get("/api/adaptive").json()["learned_count"] == 0


def test_safe_request_from_another_origin_is_not_refused(client):
    assert client.get("/api/session", headers=SIBLING).status_code == 200


def test_https_origin_with_http_app_host_is_allowed(client):
    response = client.post(
        "/api/register",
        headers={
            "Host": "kinetype.hanifrobby.my.id",
            "Origin": "https://kinetype.hanifrobby.my.id",
        },
        json={"username": "nadia", "password": "correct horse"},
    )

    assert response.status_code == 201
