import math
from dataclasses import dataclass
from datetime import datetime, timedelta

from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, select, update

from kinetype.database import utc_now
from kinetype.modules.check_limits.models import CheckLimit

MAX_TRIES = 3
WAIT_MINUTES = (1, 5, 15, 60)


@dataclass(frozen=True)
class TryState:
    attempts_left: int
    wait_seconds: int


class ChecksPausedError(Exception):
    pass


def wait_seconds_until(wait_until: datetime | None, now: datetime) -> int:
    if wait_until is None or wait_until <= now:
        return 0

    return math.ceil((wait_until - now).total_seconds())


def state_of(failed_checks: int, wait_until: datetime | None, now: datetime) -> TryState:
    wait_seconds = wait_seconds_until(wait_until, now)
    if wait_seconds:
        return TryState(attempts_left=0, wait_seconds=wait_seconds)

    return TryState(attempts_left=MAX_TRIES - failed_checks % MAX_TRIES, wait_seconds=0)


def stored_limit(db: Session, user_id: int) -> tuple[int, datetime | None]:
    row = db.exec(
        select(CheckLimit.failed_checks, CheckLimit.wait_until).where(CheckLimit.user_id == user_id)
    ).first()
    return (0, None) if row is None else (row[0], row[1])


def try_state(db: Session, user_id: int, now: datetime | None = None) -> TryState:
    return state_of(*stored_limit(db, user_id), now or utc_now())


def refuse_during_wait(db: Session, user_id: int) -> None:
    if try_state(db, user_id).wait_seconds:
        raise ChecksPausedError


def wait_after(failed_checks: int, now: datetime) -> datetime | None:
    if failed_checks % MAX_TRIES:
        return None

    round_index = min(failed_checks // MAX_TRIES, len(WAIT_MINUTES)) - 1
    return now + timedelta(minutes=WAIT_MINUTES[round_index])


def add_limit_row(db: Session, user_id: int) -> None:
    db.add(CheckLimit(user_id=user_id))
    try:
        db.commit()
    except IntegrityError:
        db.rollback()


def start_try(db: Session, user_id: int, now: datetime | None = None) -> TryState:
    now = now or utc_now()
    if db.get(CheckLimit, user_id) is None:
        add_limit_row(db, user_id)

    while True:
        db.exec(select(CheckLimit.user_id).where(CheckLimit.user_id == user_id)).one()
        failed_checks, wait_until = stored_limit(db, user_id)
        current = state_of(failed_checks, wait_until, now)
        if current.wait_seconds:
            raise ChecksPausedError

        counted = failed_checks + 1
        new_wait = wait_after(counted, now) or wait_until
        changed = db.exec(
            update(CheckLimit)
            .where(CheckLimit.user_id == user_id, CheckLimit.failed_checks == failed_checks)
            .values(failed_checks=counted, wait_until=new_wait)
        ).rowcount
        db.commit()
        if changed:
            return state_of(counted, new_wait, now)


def clear(db: Session, user_id: int) -> None:
    db.exec(
        update(CheckLimit)
        .where(CheckLimit.user_id == user_id)
        .values(failed_checks=0, wait_until=None)
    )
    db.commit()
