from conftest import enroll_and_verify, register_and_login, user_id_of
from sqlmodel import Session

from kinetype.modules.tags import service as tags_service


def put_tags(client, attempt_id: int, tags: list[str]):
    return client.put(f"/api/attempts/{attempt_id}/tags", json={"tags": tags})


def test_tags_are_trimmed_lowercased_and_deduplicated(client):
    _, verified = enroll_and_verify(client)

    response = put_tags(client, verified["id"], [" Tired ", "laptop-keyboard", "tired"])

    assert response.status_code == 200
    assert response.json() == {"tags": ["tired", "laptop-keyboard"]}


def test_saving_tags_replaces_the_old_tags(client):
    _, verified = enroll_and_verify(client)
    put_tags(client, verified["id"], ["tired", "cold-hands"])

    put_tags(client, verified["id"], ["after-coffee"])

    attempts = client.get("/api/attempts").json()
    assert [attempt["tags"] for attempt in attempts] == [["after-coffee"], []]


def test_more_than_five_tags_are_rejected(client):
    _, verified = enroll_and_verify(client)

    put_tags(client, verified["id"], ["tired"])

    response = put_tags(client, verified["id"], ["a", "b", "c", "d", "e", "f"])

    assert response.status_code == 422
    assert client.get("/api/attempts").json()[0]["tags"] == ["tired"]


def test_tag_text_over_64_characters_is_rejected(client):
    _, verified = enroll_and_verify(client)

    response = put_tags(client, verified["id"], [" " * 60 + "tired"])

    assert response.status_code == 422
    assert isinstance(response.json()["detail"], list)


def test_tags_with_spaces_or_symbols_or_too_long_are_rejected(client):
    _, verified = enroll_and_verify(client)

    for bad_tag in ["two words", "café", "-dash-first", "", "x" * 25]:
        assert put_tags(client, verified["id"], [bad_tag]).status_code == 422

    assert client.get("/api/attempts").json()[0]["tags"] == []


def test_tags_on_another_users_attempt_are_404(client):
    _, nadia_attempt = enroll_and_verify(client)
    client.post("/api/logout")
    enroll_and_verify(client, "omar")

    response = put_tags(client, nadia_attempt["id"], ["tired"])

    assert response.status_code == 404
    assert put_tags(client, 999, ["tired"]).status_code == 404


def test_attempts_filter_by_tag(client):
    rejected, verified = enroll_and_verify(client)
    put_tags(client, rejected["id"], ["tired"])
    put_tags(client, verified["id"], ["fast"])

    response = client.get("/api/attempts", params={"tag": "tired"})

    assert [attempt["id"] for attempt in response.json()] == [rejected["id"]]


def test_trend_lists_every_attempt_oldest_first_with_tags(client):
    rejected, verified = enroll_and_verify(client)
    put_tags(client, verified["id"], ["fast"])

    response = client.get("/api/trend")

    assert response.status_code == 200
    assert [(item["id"], item["tags"]) for item in response.json()] == [
        (rejected["id"], []),
        (verified["id"], ["fast"]),
    ]


def test_tag_routes_require_verified_session(client):
    register_and_login(client)

    assert put_tags(client, 1, ["tired"]).status_code == 401
    assert client.get("/api/trend").status_code == 401


def test_deleting_tags_of_user_removes_them(client):
    _, verified = enroll_and_verify(client)
    put_tags(client, verified["id"], ["tired"])
    user_id = user_id_of(client)

    with Session(client.app.state.engine) as db:
        tags_service.delete_tags_of_user(db, user_id)

        assert tags_service.tags_by_attempt(db, user_id) == {}


def test_tag_filter_is_trimmed_and_lowercased(client):
    rejected, _ = enroll_and_verify(client)
    put_tags(client, rejected["id"], ["tired"])

    response = client.get("/api/attempts", params={"tag": " Tired "})

    assert [attempt["id"] for attempt in response.json()] == [rejected["id"]]


def test_setting_tags_never_removes_another_users_tags(client):
    _, verified = enroll_and_verify(client)
    put_tags(client, verified["id"], ["tired"])
    client.post("/api/logout")
    enroll_and_verify(client, "omar")
    nadia_id, omar_id = user_id_of(client, "nadia"), user_id_of(client, "omar")

    with Session(client.app.state.engine) as db:
        tags_service.set_tags(db, omar_id, verified["id"], [])

        assert tags_service.tags_by_attempt(db, nadia_id) == {verified["id"]: ["tired"]}
