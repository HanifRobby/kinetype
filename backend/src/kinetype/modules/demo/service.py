import random
import zlib
from datetime import datetime, timedelta

from sqlmodel import Session

from kinetype.database import utc_now
from kinetype.modules.adaptive import service as adaptive_service
from kinetype.modules.challenge import service as challenge_service
from kinetype.modules.challenge.schemas import AttemptLabel
from kinetype.modules.enrollment import service as enrollment_service
from kinetype.modules.enrollment.schemas import TypingSubmission
from kinetype.modules.identity import service as identity_service
from kinetype.modules.keystrokes.events import KeyEvent
from kinetype.modules.samples import service as samples_service
from kinetype.modules.tags import service as tags_service

DEMO_USERNAME = "demo"
DEMO_PASSWORD = "demo-typing"
OWNER = "owner"
STRANGER = "stranger"
LABELS: dict[str, AttemptLabel] = {OWNER: "owner", STRANGER: "someone_else"}

RANDOM_SEED = 7
BASE_INTERVAL_MS = 190
BASE_HOLD_MS = 95
KEY_JITTER = 0.08
SESSION_DRIFT = 0.04
ENROLLMENT_DAYS_AGO = 6
ENROLLMENT_GAP = timedelta(minutes=3)
ATTEMPT_PLAN = [
    (5, OWNER),
    (4, OWNER),
    (3, STRANGER),
    (3, OWNER),
    (2, OWNER),
    (1, STRANGER),
    (1, OWNER),
    (0, OWNER),
]
KEY_CODES = {" ": "Space", ",": "Comma", ".": "Period"}


class DemoUserExistsError(Exception):
    pass


def key_code(character: str) -> str:
    return KEY_CODES.get(character, f"Key{character.upper()}")


def habit(typist: str, token: str) -> float:
    return 0.7 + (zlib.crc32(f"{typist}:{token}".encode()) % 600) / 1000


def typed_events(text: str, typist: str, rng: random.Random) -> list[KeyEvent]:
    pace = rng.gauss(1, SESSION_DRIFT)
    events = []
    down = 0.0
    previous = None

    for character in text:
        if previous is not None:
            interval = BASE_INTERVAL_MS * pace * habit(typist, previous + character)
            down += interval * rng.gauss(1, KEY_JITTER)

        hold = BASE_HOLD_MS * pace * habit(typist, character) * rng.gauss(1, KEY_JITTER)
        events.append(KeyEvent(code=key_code(character), key=character, down=down, up=down + hold))
        previous = character

    return events


def typed_submission(
    sentence_id: int, text: str, typist: str, rng: random.Random
) -> TypingSubmission:
    return TypingSubmission(
        sentence_id=sentence_id, typed_text=text, events=typed_events(text, typist, rng)
    )


def remove_demo_user(db: Session, user_id: int) -> None:
    tags_service.delete_tags_of_user(db, user_id)
    adaptive_service.clear_learned(db, user_id)
    challenge_service.delete_attempts(db, user_id)
    samples_service.delete_samples_of_user(db, user_id)
    identity_service.delete_user(db, user_id)


def enroll(db: Session, user_id: int, started_at: datetime, rng: random.Random) -> None:
    for index in range(enrollment_service.REQUIRED_SAMPLES):
        step = enrollment_service.next_step(db, user_id, rng)
        enrollment_service.submit_sample(
            db,
            user_id,
            typed_submission(step.sentence_id, step.text, OWNER, rng),
            created_at=started_at + index * ENROLLMENT_GAP,
        )


def attempt_days(db: Session, user_id: int, now: datetime, rng: random.Random) -> None:
    for days_ago, typist in ATTEMPT_PLAN:
        challenge = challenge_service.issue_sentence(db, user_id, rng)
        challenge_service.check_attempt(
            db,
            user_id,
            typed_submission(challenge.sentence_id, challenge.text, typist, rng),
            challenge.sentence_id,
            created_at=now - timedelta(days=days_ago, minutes=rng.randint(0, 240)),
            label=LABELS[typist],
        )


def seed_demo_user(db: Session, reset: bool, now: datetime | None = None) -> int:
    now = now or utc_now()
    existing = identity_service.find_user_by_username(db, DEMO_USERNAME)
    if existing is not None:
        if not reset:
            raise DemoUserExistsError(DEMO_USERNAME)

        remove_demo_user(db, existing.id)

    rng = random.Random(RANDOM_SEED)
    user = identity_service.register_user(db, DEMO_USERNAME, DEMO_PASSWORD)
    enroll(db, user.id, now - timedelta(days=ENROLLMENT_DAYS_AGO), rng)
    attempt_days(db, user.id, now, rng)
    return user.id
