import threading
from concurrent.futures import ThreadPoolExecutor

import pytest
from conftest import (
    PASSWORD,
    RHYTHM_MS,
    enroll_and_verify,
    register_and_enroll,
    row_counts,
    submission_for,
)
from fastapi.testclient import TestClient
from sqlalchemy import make_url

from kinetype.modules.check_limits import service as check_limits_service
from kinetype.modules.samples import service as samples_service

USER_ID = 1
PATHS = ["/api/challenge", "/api/someone-else"]
EXPIRED = "The sentence expired. Type this new one."
NOT_ISSUED = "Sentence was not issued"


def issued_rows(client) -> int:
    return row_counts(client, USER_ID)["issued_sentences"]


@pytest.mark.parametrize("path", PATHS)
def test_reload_within_5_minutes_gives_the_same_sentence(client, clock, path):
    enroll_and_verify(client)
    first = client.get(path).json()

    clock.advance(minutes=4, seconds=59)

    assert client.get(path).json()["sentence_id"] == first["sentence_id"]


@pytest.mark.parametrize("path", PATHS)
def test_reload_after_5_minutes_gives_a_new_sentence_in_the_same_row(client, clock, path):
    enroll_and_verify(client)
    first = client.get(path).json()

    clock.advance(minutes=5)
    second = client.get(path).json()

    assert second["sentence_id"] != first["sentence_id"]
    assert client.post(path, json=submission_for(first, 3)).json()["detail"] == NOT_ISSUED
    assert issued_rows(client) == 1


def test_check_and_someone_else_have_their_own_sentence(client, clock):
    enroll_and_verify(client)
    check = client.get("/api/challenge").json()
    other = client.get("/api/someone-else").json()

    assert issued_rows(client) == 2
    assert client.get("/api/challenge").json()["sentence_id"] == check["sentence_id"]
    assert client.get("/api/someone-else").json()["sentence_id"] == other["sentence_id"]


@pytest.mark.parametrize("path", PATHS)
def test_a_sentence_counts_until_10_minutes_after_it_was_issued(client, clock, path):
    enroll_and_verify(client)
    step = client.get(path).json()

    clock.advance(minutes=10)

    assert client.post(path, json=submission_for(step, 3)).status_code == 200


@pytest.mark.parametrize("path", PATHS)
def test_an_expired_sentence_costs_no_try(client, clock, path):
    enroll_and_verify(client)
    step = client.get(path).json()

    clock.advance(minutes=10, seconds=1)
    response = client.post(path, json=submission_for(step, 3, 2 * RHYTHM_MS))

    assert (response.status_code, response.json()) == (410, {"detail": EXPIRED})
    challenge = client.get("/api/challenge").json()
    assert challenge["attempts_left"] == check_limits_service.MAX_TRIES
    assert client.get(path).json()["sentence_id"] != step["sentence_id"]


@pytest.mark.parametrize("path", PATHS)
def test_an_old_cookie_does_not_bring_back_a_used_sentence(client, clock, path):
    enroll_and_verify(client)
    step = client.get(path).json()
    old_cookies = dict(client.cookies)
    assert client.post(path, json=submission_for(step, 3)).status_code == 200

    old_browser = TestClient(client.app, cookies=old_cookies)
    response = old_browser.post(path, json=submission_for(step, 4))

    assert (response.status_code, response.json()["detail"]) == (400, NOT_ISSUED)


def test_an_old_cookie_does_not_bring_back_an_expired_sentence(client, clock):
    register_and_enroll(client)
    step = client.get("/api/challenge").json()
    old_cookies = dict(client.cookies)

    clock.advance(minutes=11)
    old_browser = TestClient(client.app, cookies=old_cookies)

    assert old_browser.post("/api/challenge", json=submission_for(step, 3)).status_code == 410


def test_signing_in_again_keeps_the_sentence(client, clock):
    register_and_enroll(client)
    first = client.get("/api/challenge").json()

    client.post("/api/login", json={"username": "nadia", "password": PASSWORD})

    assert client.get("/api/challenge").json()["sentence_id"] == first["sentence_id"]


def test_invalid_input_does_not_use_up_the_sentence(client, clock):
    register_and_enroll(client)
    step = client.get("/api/challenge").json()
    valid = submission_for(step, 3)

    refused = client.post("/api/challenge", json=valid | {"events": []})

    assert refused.status_code == 422
    assert client.post("/api/challenge", json=valid).json()["status"] == "verified"


@pytest.mark.parametrize(
    "remove",
    [
        lambda client: client.post("/api/adaptive/reset"),
        lambda client: client.delete("/api/enroll"),
        lambda client: client.post("/api/account/delete", json={"password": PASSWORD}),
    ],
    ids=["profile reset", "rebuild", "account delete"],
)
def test_reset_rebuild_and_delete_remove_the_sentences(client, clock, remove):
    enroll_and_verify(client)
    client.get("/api/challenge")
    client.get("/api/someone-else")

    assert remove(client).is_success

    assert issued_rows(client) == 0


def submit_twice(client, monkeypatch, pause) -> list[tuple]:
    register_and_enroll(client)
    step = client.get("/api/challenge").json()
    original = samples_service.refuse_stored_timings

    def paused_check(*arguments):
        pause()
        original(*arguments)

    monkeypatch.setattr(samples_service, "refuse_stored_timings", paused_check)
    browsers = [client, TestClient(client.app, cookies=dict(client.cookies))]
    with ThreadPoolExecutor() as pool:
        submissions = [
            pool.submit(browser.post, "/api/challenge", json=submission_for(step, 3))
            for browser in browsers
        ]

    responses = [submission.result() for submission in submissions]
    assert len(client.get("/api/attempts").json()) == 1
    return sorted(
        (response.status_code, response.json().get("status", response.json().get("detail")))
        for response in responses
    )


def needs_postgresql(database_url: str) -> None:
    if make_url(database_url).get_backend_name() != "postgresql":
        pytest.skip("needs a database that runs two writes at once")


def test_two_submissions_that_are_checked_together_give_one_result(
    client, clock, database_url, monkeypatch
):
    needs_postgresql(database_url)
    both_are_checking = threading.Barrier(2, timeout=10)

    answers = submit_twice(client, monkeypatch, both_are_checking.wait)

    assert answers == [(200, "verified"), (400, NOT_ISSUED)]


def test_a_submission_that_ends_after_its_twin_is_not_issued(
    client, clock, database_url, monkeypatch
):
    needs_postgresql(database_url)
    one_is_inside = threading.Lock()
    twin_is_saved = threading.Event()
    original_clear = check_limits_service.clear

    def pause_one():
        if one_is_inside.acquire(blocking=False):
            twin_is_saved.wait(10)

    def clear_and_release(*arguments):
        original_clear(*arguments)
        twin_is_saved.set()

    monkeypatch.setattr(check_limits_service, "clear", clear_and_release)

    answers = submit_twice(client, monkeypatch, pause_one)

    assert answers == [(200, "verified"), (400, NOT_ISSUED)]
