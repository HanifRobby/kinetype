import random
from datetime import timedelta
from importlib import resources
from typing import Literal

from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, col, delete, select

from kinetype.database import utc_now
from kinetype.modules.sentences.models import Sentence, SentenceIssue

SENTENCES_FILE = "sentences.txt"
SENTENCE_SHOWN_FOR = timedelta(minutes=5)
SENTENCE_ACCEPTED_FOR = timedelta(minutes=10)

SentencePurpose = Literal["check", "someone_else"]


class NoSentenceLeftError(Exception):
    pass


class SentenceNotIssuedError(Exception):
    pass


class SentenceExpiredError(Exception):
    pass


def read_sentence_pool() -> list[str]:
    content = resources.files(__package__).joinpath(SENTENCES_FILE).read_text(encoding="utf-8")
    return [line.strip() for line in content.splitlines() if line.strip()]


def seed_sentences(db: Session) -> None:
    if db.exec(select(Sentence.id)).first() is not None:
        return

    db.add_all(Sentence(text=text) for text in read_sentence_pool())
    db.commit()


def get_sentence(db: Session, sentence_id: int) -> Sentence | None:
    return db.get(Sentence, sentence_id)


def pick_sentence(
    db: Session, excluded_ids: set[int], rng: random.Random | None = None
) -> Sentence:
    query = select(Sentence).where(col(Sentence.id).not_in(excluded_ids)).order_by(col(Sentence.id))
    candidates = db.exec(query).all()
    if not candidates:
        raise NoSentenceLeftError

    return (rng or random).choice(candidates)


def find_issued(db: Session, user_id: int, purpose: SentencePurpose) -> SentenceIssue | None:
    return db.get(SentenceIssue, (user_id, purpose), populate_existing=True)


def present_sentence(
    db: Session,
    user_id: int,
    purpose: SentencePurpose,
    excluded_ids: set[int],
    rng: random.Random | None = None,
) -> Sentence:
    issued = find_issued(db, user_id, purpose)
    now = utc_now()
    if issued is not None and now - issued.issued_at < SENTENCE_SHOWN_FOR:
        return db.get_one(Sentence, issued.sentence_id)

    previous_ids = set() if issued is None else {issued.sentence_id}
    sentence = pick_sentence(db, excluded_ids | previous_ids, rng)
    db.merge(
        SentenceIssue(user_id=user_id, purpose=purpose, sentence_id=sentence.id, issued_at=now)
    )
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        return present_sentence(db, user_id, purpose, excluded_ids, rng)

    return sentence


def issued_sentence(
    db: Session, user_id: int, purpose: SentencePurpose, sentence_id: int
) -> Sentence:
    issued = find_issued(db, user_id, purpose)
    if issued is None or issued.sentence_id != sentence_id:
        raise SentenceNotIssuedError

    if utc_now() - issued.issued_at > SENTENCE_ACCEPTED_FOR:
        raise SentenceExpiredError

    return db.get_one(Sentence, sentence_id)


def use_up(db: Session, user_id: int, purpose: SentencePurpose, sentence_id: int) -> None:
    used = db.exec(
        delete(SentenceIssue).where(
            col(SentenceIssue.user_id) == user_id,
            col(SentenceIssue.purpose) == purpose,
            col(SentenceIssue.sentence_id) == sentence_id,
        )
    )
    if not used.rowcount:
        raise SentenceNotIssuedError

    db.commit()


def forget_issued(db: Session, user_id: int) -> None:
    db.exec(delete(SentenceIssue).where(col(SentenceIssue.user_id) == user_id))
