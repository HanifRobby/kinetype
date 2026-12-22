from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from threading import Barrier, Thread

import pytest
from sqlalchemy.exc import NoResultFound
from sqlmodel import Session

from kinetype.app import prepare_database
from kinetype.database import build_engine
from kinetype.modules.check_limits import service
from kinetype.modules.identity import service as identity_service

NOW = datetime(2026, 12, 22, 9, 0, tzinfo=UTC)


@pytest.fixture
def db(database_url: str):
    engine = build_engine(database_url)
    prepare_database(engine)
    with Session(engine) as session:
        yield session

    engine.dispose()


@pytest.fixture
def user_id(db: Session) -> int:
    return identity_service.register_user(db, "nadia", "correct horse").id


def fail_tries(db: Session, user_id: int, count: int, now: datetime = NOW) -> service.TryState:
    for _ in range(count):
        state = service.start_try(db, user_id, now)

    return state


def test_new_account_has_all_tries(db, user_id):
    assert service.try_state(db, user_id, NOW) == service.TryState(attempts_left=3, wait_seconds=0)


def test_each_try_counts_until_a_wait_starts(db, user_id):
    states = [service.start_try(db, user_id, NOW) for _ in range(3)]

    assert [state.attempts_left for state in states] == [2, 1, 0]
    assert states[-1].wait_seconds == 60
    assert service.try_state(db, user_id, NOW + timedelta(seconds=20)).wait_seconds == 40


def test_try_during_a_wait_is_refused(db, user_id):
    fail_tries(db, user_id, 3)

    with pytest.raises(service.ChecksPausedError):
        service.start_try(db, user_id, NOW + timedelta(seconds=30))

    assert service.try_state(db, user_id, NOW + timedelta(seconds=30)).attempts_left == 0


def test_waits_grow_after_each_round(db, user_id):
    waits = []
    now = NOW
    for _ in range(5):
        waits.append(fail_tries(db, user_id, 3, now).wait_seconds)
        now += timedelta(seconds=waits[-1])

    assert waits == [60, 5 * 60, 15 * 60, 60 * 60, 60 * 60]
    assert service.try_state(db, user_id, now) == service.TryState(attempts_left=3, wait_seconds=0)


def test_clear_gives_all_tries_back(db, user_id):
    fail_tries(db, user_id, 3)

    service.clear(db, user_id)

    assert service.try_state(db, user_id, NOW) == service.TryState(attempts_left=3, wait_seconds=0)
    assert fail_tries(db, user_id, 3).wait_seconds == 60


def test_two_tries_at_the_same_time_are_both_counted(database_url, tmp_path, monkeypatch):
    url = database_url if database_url != "sqlite://" else f"sqlite:///{tmp_path / 'tries.db'}"
    engine = build_engine(url)
    prepare_database(engine)
    with Session(engine) as session:
        user_id = identity_service.register_user(session, "nadia", "correct horse").id
        service.start_try(session, user_id, NOW)

    both_read = Barrier(2)
    first_reads = iter(range(2))
    read_limit = service.stored_limit

    def read_together(db, user_id):
        stored = read_limit(db, user_id)
        if next(first_reads, None) is not None:
            both_read.wait(timeout=5)

        return stored

    monkeypatch.setattr(service, "stored_limit", read_together)

    def one_try() -> None:
        with Session(engine) as session:
            service.start_try(session, user_id, NOW)

    with ThreadPoolExecutor(max_workers=2) as executor:
        for future in [executor.submit(one_try) for _ in range(2)]:
            future.result()

    monkeypatch.setattr(service, "stored_limit", read_limit)
    with Session(engine) as session:
        state = service.try_state(session, user_id, NOW)

    engine.dispose()
    assert state == service.TryState(attempts_left=0, wait_seconds=60)


def test_try_is_counted_when_a_verified_check_clears_the_limit_meanwhile(db, user_id, monkeypatch):
    service.start_try(db, user_id, NOW)
    read_limit = service.stored_limit
    reads = iter(range(1))

    def read_then_clear(session, user_id):
        stored = read_limit(session, user_id)
        if next(reads, None) is not None:
            service.clear(session, user_id)

        return stored

    monkeypatch.setattr(service, "stored_limit", read_then_clear)
    states = []
    worker = Thread(target=lambda: states.append(service.start_try(db, user_id, NOW)), daemon=True)
    worker.start()
    worker.join(timeout=5)

    assert [state.attempts_left for state in states] == [2]


def test_try_of_a_user_that_is_gone_ends_with_an_error(db):
    with pytest.raises(NoResultFound):
        service.start_try(db, 999, NOW)
