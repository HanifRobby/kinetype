import pytest
from conftest import register_and_login


@pytest.mark.parametrize("bad_password", ["tiny-pw", "x" * 129])
@pytest.mark.parametrize(
    ("path", "needs_login", "extra_fields"),
    [
        ("/api/register", False, {"username": "nadia"}),
        ("/api/login", False, {"username": "nadia"}),
        ("/api/account/delete", True, {}),
    ],
)
def test_validation_error_never_includes_password(
    client, bad_password: str, path: str, needs_login: bool, extra_fields: dict[str, str]
) -> None:
    if needs_login:
        register_and_login(client)

    response = client.post(path, json={**extra_fields, "password": bad_password})

    assert response.status_code == 422
    assert bad_password not in response.text
    errors = response.json()["detail"]
    assert errors
    for error in errors:
        assert "input" not in error
        assert {"type", "loc", "msg"} <= error.keys()


def test_nan_in_typing_submission_is_422_and_not_500(client) -> None:
    register_and_login(client)
    step = client.get("/api/enroll/next").json()
    payload = (
        f'{{"sentence_id": {step["sentence_id"]}, "typed_text": "a", '
        '"events": [{"code": "KeyA", "key": "a", "down": NaN, "up": 10}]}'
    )

    response = client.post(
        "/api/enroll",
        content=payload,
        headers={"Content-Type": "application/json"},
    )

    assert response.status_code == 422
    assert "input" not in response.json()["detail"][0]
