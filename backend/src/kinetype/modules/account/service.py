from sqlmodel import Session

from kinetype.modules.adaptive import service as adaptive_service
from kinetype.modules.challenge import service as challenge_service
from kinetype.modules.identity import service as identity_service
from kinetype.modules.samples import service as samples_service
from kinetype.modules.sentences import service as sentences_service
from kinetype.modules.tags import service as tags_service


def delete_typing_data(db: Session, user_id: int) -> None:
    tags_service.delete_tags_of_user(db, user_id)
    adaptive_service.clear_learned(db, user_id)
    challenge_service.delete_attempts(db, user_id)
    samples_service.delete_samples_of_user(db, user_id)
    sentences_service.forget_issued(db, user_id)


def delete_account(db: Session, user_id: int) -> None:
    identity_service.lock_user(db, user_id)
    delete_typing_data(db, user_id)
    identity_service.delete_user(db, user_id)
