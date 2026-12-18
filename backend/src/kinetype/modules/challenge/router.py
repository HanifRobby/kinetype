from fastapi import APIRouter, Request

from kinetype.database import DbSessionDep
from kinetype.modules.challenge import service
from kinetype.modules.challenge.schemas import ChallengeOutcome, ChallengeSentence
from kinetype.modules.enrollment.schemas import TypingSubmission
from kinetype.web_errors import typing_check_errors
from kinetype.web_session import (
    PasswordUserIdDep,
    clear_session,
    failed_attempts,
    forget_challenge_sentence,
    issued_challenge_sentence,
    mark_verified,
    record_failed_attempt,
    remember_challenge_sentence,
)

router = APIRouter(prefix="/api/challenge", tags=["challenge"])


def attempts_left(request: Request) -> int:
    return service.MAX_FAILED_ATTEMPTS - failed_attempts(request)


@router.get("")
def read_challenge(
    request: Request, user_id: PasswordUserIdDep, db: DbSessionDep
) -> ChallengeSentence:
    with typing_check_errors():
        challenge = service.issue_challenge(db, user_id, attempts_left(request))

    remember_challenge_sentence(request, challenge.sentence_id)
    return challenge


@router.post("")
def submit_challenge(
    submission: TypingSubmission, request: Request, user_id: PasswordUserIdDep, db: DbSessionDep
) -> ChallengeOutcome:
    with typing_check_errors():
        verdict, result = service.check_attempt(
            db, user_id, submission, issued_challenge_sentence(request)
        )

    if verdict != "too_many_typos":
        forget_challenge_sentence(request)

    if verdict == "accepted":
        mark_verified(request)
        return ChallengeOutcome(
            status="verified", attempts_left=attempts_left(request), result=result
        )

    if verdict == "rejected":
        if record_failed_attempt(request) >= service.MAX_FAILED_ATTEMPTS:
            clear_session(request)
            return ChallengeOutcome(status="locked_out", attempts_left=0, result=result)

        return ChallengeOutcome(
            status="rejected", attempts_left=attempts_left(request), result=result
        )

    return ChallengeOutcome(status=verdict, attempts_left=attempts_left(request), result=None)
