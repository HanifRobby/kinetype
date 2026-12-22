import random
import re
from collections.abc import Iterator

import pytest
from sqlmodel import Session, SQLModel, col, select

from kinetype.database import build_engine
from kinetype.modules.sentences import service
from kinetype.modules.sentences.models import Sentence

ALLOWED_CHARACTERS = re.compile(r"^[a-z ,.]+$")


@pytest.fixture
def db(database_url: str) -> Iterator[Session]:
    engine = build_engine(database_url)
    SQLModel.metadata.create_all(engine)
    with Session(engine) as session:
        yield session

    engine.dispose()


def test_pick_sentence_uses_the_given_random_generator(db):
    service.seed_sentences(db)

    picks = {service.pick_sentence(db, set(), random.Random(3)).id for _ in range(5)}

    assert len(picks) == 1


def test_pool_has_fifty_sentences_within_length_limits():
    sentences = service.read_sentence_pool()

    assert len(sentences) == 50
    assert len(set(sentences)) == 50
    assert all(60 <= len(sentence) <= 120 for sentence in sentences)
    assert all(ALLOWED_CHARACTERS.fullmatch(sentence) for sentence in sentences)


def test_seed_is_idempotent(db: Session):
    service.seed_sentences(db)
    service.seed_sentences(db)

    assert len(db.exec(select(Sentence)).all()) == 50


def test_get_sentence_returns_seeded_sentence_or_none(db: Session):
    service.seed_sentences(db)
    first = db.exec(select(Sentence)).first()

    assert first is not None
    assert service.get_sentence(db, first.id) == first
    assert service.get_sentence(db, 9999) is None


def test_pick_sentence_never_returns_excluded_ids(db: Session):
    service.seed_sentences(db)
    all_ids = {sentence.id for sentence in db.exec(select(Sentence)).all()}
    excluded_ids = set(sorted(all_ids)[:-1])
    remaining_id = (all_ids - excluded_ids).pop()

    picked_ids = {service.pick_sentence(db, excluded_ids).id for _ in range(20)}

    assert picked_ids == {remaining_id}


def test_pick_sentence_raises_when_all_are_excluded(db: Session):
    service.seed_sentences(db)
    all_ids = {sentence.id for sentence in db.exec(select(Sentence)).all()}

    with pytest.raises(service.NoSentenceLeftError):
        service.pick_sentence(db, all_ids)


def test_pick_sentence_follows_id_order_after_a_row_changes(db: Session):
    service.seed_sentences(db)
    first = db.exec(select(Sentence).order_by(col(Sentence.id))).first()
    assert first is not None
    first.text = f"{first.text} again"
    db.commit()
    sentences = db.exec(select(Sentence).order_by(col(Sentence.id))).all()

    picked = service.pick_sentence(db, set(), random.Random(7))

    assert picked.id == random.Random(7).choice(sentences).id
