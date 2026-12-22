from concurrent.futures import ThreadPoolExecutor
from functools import partial
from pathlib import Path
from threading import Barrier, Event
from types import SimpleNamespace

import pytest
from conftest import INVITE_CODE, PASSWORD, register_and_login
from fastapi.testclient import TestClient

from kinetype import database
from kinetype.app import create_app
from kinetype.modules.identity import service as identity_service
from kinetype.settings import Settings

POOL_SIZE = 2
WAITING_REQUESTS = POOL_SIZE + 2


@pytest.fixture
def small_pool_app(database_url: str, tmp_path: Path, monkeypatch):
    if database_url.startswith("sqlite"):
        database_url = f"sqlite:///{(tmp_path / 'pool.db').as_posix()}"

    small_pool = partial(
        database.create_engine, pool_size=POOL_SIZE, max_overflow=0, pool_timeout=1
    )
    monkeypatch.setattr(database, "create_engine", small_pool)
    return create_app(Settings(secret_key="test", database_url=database_url))


def sign_in(client: TestClient, username: str) -> int:
    return client.post("/api/login", json={"username": username, "password": PASSWORD}).status_code


def sign_up(client: TestClient, username: str) -> int:
    return client.post(
        "/api/register",
        json={"username": f"new_{username}", "password": PASSWORD, "invite_code": INVITE_CODE},
    ).status_code


def delete_account(client: TestClient, username: str) -> int:
    return client.post("/api/account/delete", json={"password": PASSWORD}).status_code


@pytest.mark.parametrize(("send", "done"), [(sign_in, 200), (sign_up, 201), (delete_account, 204)])
def test_requests_that_wait_for_a_hash_hold_no_connection(small_pool_app, monkeypatch, send, done):
    everyone_waits = Barrier(WAITING_REQUESTS + 1)
    may_continue = Event()

    def wait_in_line() -> None:
        everyone_waits.wait(timeout=10)
        may_continue.wait(timeout=10)

    def slow_match(password_hash: str, password: str) -> bool:
        wait_in_line()
        return True

    def slow_hash(password: str) -> str:
        wait_in_line()
        return "hashed"

    with TestClient(small_pool_app) as health_client, ThreadPoolExecutor() as pool:
        usernames = [f"user_{number}" for number in range(WAITING_REQUESTS)]
        clients = [TestClient(small_pool_app) for _ in usernames]
        for client, username in zip(clients, usernames, strict=True):
            register_and_login(client, username)

        monkeypatch.setattr(identity_service, "password_matches", slow_match)
        monkeypatch.setattr(identity_service, "hash_password", slow_hash)
        monkeypatch.setattr(
            identity_service,
            "password_hasher",
            SimpleNamespace(check_needs_rehash=lambda password_hash: False),
        )
        requests = [
            pool.submit(send, client, username)
            for client, username in zip(clients, usernames, strict=True)
        ]
        everyone_waits.wait(timeout=10)
        held_connections = small_pool_app.state.engine.pool.checkedout()
        health = health_client.get("/api/health")
        may_continue.set()

    assert held_connections == 0
    assert health.status_code == 200
    assert [request.result() for request in requests] == [done] * WAITING_REQUESTS
