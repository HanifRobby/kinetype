import random
from datetime import UTC, datetime, timedelta

import pytest
from sqlmodel import Session

from kinetype.app import prepare_database
from kinetype.database import build_engine
from kinetype.modules.challenge import service as challenge_service
from kinetype.modules.demo import service as demo_service
from kinetype.modules.enrollment import service as enrollment_service
from kinetype.modules.identity import service as identity_service
from kinetype.modules.keystrokes.verifier import build_profile
from kinetype.modules.samples import service as samples_service
from kinetype.modules.tags import service as tags_service

NOW = datetime(2026, 3, 20, 12, 0, tzinfo=UTC)
MIN_PAIRS_WITH_SPREAD = 10


@pytest.fixture
def db(database_url):
    engine = build_engine(database_url)
    prepare_database(engine)
    with Session(engine) as session:
        yield session

    engine.dispose()


def test_seeds_enrolled_user_with_verified_and_rejected_attempts_over_days(db):
    user_id = demo_service.seed_demo_user(db, reset=False, now=NOW)

    assert identity_service.is_enrolled(identity_service.get_user(db, user_id))
    attempts = challenge_service.list_attempts(db, user_id)
    planned = [typist == demo_service.OWNER for _, typist in demo_service.ATTEMPT_PLAN]
    assert sorted(attempt.accepted for attempt in attempts) == sorted(planned)
    assert len({attempt.created_at.date() for attempt in attempts}) >= 4
    assert all(attempt.created_at <= NOW for attempt in attempts)
    assert samples_service.enrollment_samples(db, user_id)[-1].created_at < min(
        attempt.created_at for attempt in attempts
    )


def test_seeding_leaves_global_random_state_alone(db):
    random.seed(5)
    state_before = random.getstate()

    demo_service.seed_demo_user(db, reset=False, now=NOW)

    assert random.getstate() == state_before


def test_profile_has_human_spread(db):
    user_id = demo_service.seed_demo_user(db, reset=False, now=NOW)

    profile = build_profile(enrollment_service.enrollment_digraphs(db, user_id))

    assert sum(pair.mad_down_down > 0 for pair in profile.values()) >= MIN_PAIRS_WITH_SPREAD
    assert sum(pair.mad_hold > 0 for pair in profile.values()) >= MIN_PAIRS_WITH_SPREAD


def test_refuses_existing_user_without_reset(db):
    demo_service.seed_demo_user(db, reset=False, now=NOW)

    with pytest.raises(demo_service.DemoUserExistsError):
        demo_service.seed_demo_user(db, reset=False, now=NOW)


def test_reset_replaces_demo_user_and_keeps_other_users(db):
    other = identity_service.register_user(db, "someone", "another password")
    first_id = demo_service.seed_demo_user(db, reset=False, now=NOW)
    first_count = len(challenge_service.list_attempts(db, first_id))

    second_id = demo_service.seed_demo_user(db, reset=True, now=NOW)

    assert len(challenge_service.list_attempts(db, second_id)) == first_count
    assert identity_service.find_user(db, other.id) is not None


def test_reset_removes_tags_of_old_demo_user(db):
    first_id = demo_service.seed_demo_user(db, reset=False, now=NOW)
    attempt_id = challenge_service.list_attempts(db, first_id)[0].id
    tags_service.set_tags(db, first_id, attempt_id, ["tired"])

    demo_service.seed_demo_user(db, reset=True, now=NOW)

    assert tags_service.tags_by_attempt(db, first_id) == {}


def test_stranger_checks_are_labelled_someone_else(db):
    user_id = demo_service.seed_demo_user(db, reset=False, now=NOW)

    attempts = challenge_service.list_attempts(db, user_id)
    labels = [attempt.label for attempt in attempts]
    planned = [
        "owner" if typist == demo_service.OWNER else "someone_else"
        for _, typist in demo_service.ATTEMPT_PLAN
    ]
    assert sorted(labels) == sorted(planned)
    assert labels.count("someone_else") == 2

    counts = challenge_service.attempt_counts(db, user_id, NOW - timedelta(days=7))
    owner_attempts = [attempt for attempt in attempts if attempt.label == "owner"]
    assert counts.recent == len(owner_attempts)
    assert counts.recent_accepted == sum(attempt.accepted for attempt in owner_attempts)
