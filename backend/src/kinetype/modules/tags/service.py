import re
from collections import defaultdict
from collections.abc import Collection

from sqlmodel import Session, col, delete, select

from kinetype.modules.identity import service as identity_service
from kinetype.modules.tags.models import AttemptTag

MAX_TAGS = 5
MAX_TAG_LENGTH = 24
TAG_PATTERN = re.compile(rf"[a-z0-9][a-z0-9-]{{0,{MAX_TAG_LENGTH - 1}}}")
TAG_RULES = (
    f"A check can have up to {MAX_TAGS} tags. Each tag has up to {MAX_TAG_LENGTH} letters, "
    "numbers and dashes, and does not start with a dash."
)


class InvalidTagsError(Exception):
    pass


def normalise_tag(tag: str) -> str:
    return tag.strip().lower()


def set_tags(db: Session, user_id: int, attempt_id: int, tags: list[str]) -> list[str]:
    unique_tags = list(dict.fromkeys(normalise_tag(tag) for tag in tags))
    if len(tags) > MAX_TAGS or not all(TAG_PATTERN.fullmatch(tag) for tag in unique_tags):
        raise InvalidTagsError(TAG_RULES)

    identity_service.lock_user(db, user_id)
    db.exec(
        delete(AttemptTag).where(
            col(AttemptTag.user_id) == user_id, col(AttemptTag.attempt_id) == attempt_id
        )
    )
    db.add_all(AttemptTag(user_id=user_id, attempt_id=attempt_id, tag=tag) for tag in unique_tags)
    db.commit()
    return unique_tags


def tags_by_attempt(
    db: Session, user_id: int, attempt_ids: Collection[int] | None = None
) -> dict[int, list[str]]:
    query = select(AttemptTag).where(AttemptTag.user_id == user_id).order_by(col(AttemptTag.id))
    if attempt_ids is not None:
        query = query.where(col(AttemptTag.attempt_id).in_(attempt_ids))

    tags: dict[int, list[str]] = defaultdict(list)
    for row in db.exec(query):
        tags[row.attempt_id].append(row.tag)
    return dict(tags)


def attempt_ids_with_tag(db: Session, user_id: int, tag: str) -> set[int]:
    query = select(AttemptTag.attempt_id).where(
        AttemptTag.user_id == user_id, AttemptTag.tag == normalise_tag(tag)
    )
    return set(db.exec(query).all())


def delete_tags_of_user(db: Session, user_id: int) -> None:
    db.exec(delete(AttemptTag).where(col(AttemptTag.user_id) == user_id))
