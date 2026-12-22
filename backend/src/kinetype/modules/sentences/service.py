import random
from importlib import resources

from sqlmodel import Session, col, select

from kinetype.modules.sentences.models import Sentence

SENTENCES_FILE = "sentences.txt"


class NoSentenceLeftError(Exception):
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
