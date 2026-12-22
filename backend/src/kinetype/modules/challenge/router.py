from fastapi import APIRouter, Request

from kinetype.database import DbSessionDep
from kinetype.modules.challenge import service
from kinetype.modules.challenge.schemas import ChallengeOutcome, ChallengeSentence
from kinetype.modules.check_limits import service as check_limits_service
from kinetype.modules.enrollment.schemas import TypingSubmission
from kinetype.web_errors import typing_check_errors
from kinetype.web_session import (
    PasswordUserIdDep,
    clear_session,
    forget_challenge_sentence,
    issued_challenge_sentence,
    mark_verified,
    remember_challenge_sentence,
)

router = APIRouter(prefix="/api/challenge", tags=["challenge"])


@router.get("")
def read_challenge(
    request: Request, user_id: PasswordUserIdDep, db: DbSessionDep
) -> ChallengeSentence:
    with typing_check_errors():
        challenge = service.issue_challenge(
            db, user_id, check_limits_service.try_state(db, user_id)
        )

    remember_challenge_sentence(request, challenge.sentence_id)
    return challenge


@router.post("")
def submit_challenge(
    submission: TypingSubmission, request: Request, user_id: PasswordUserIdDep, db: DbSessionDep
) -> ChallengeOutcome:
    with typing_check_errors():
        verdict, result = service.check_attempt(
            db, user_id, submission, issued_challenge_sentence(request), count_try=True
        )

    if verdict != "too_many_typos":
        forget_challenge_sentence(request)

    tries = check_limits_service.try_state(db, user_id)
    if verdict == "accepted":
        mark_verified(request)
        return ChallengeOutcome(
            status="verified",
            attempts_left=tries.attempts_left,
            wait_seconds=tries.wait_seconds,
            result=result,
        )

    if verdict != "too_many_typos" and tries.wait_seconds:
        clear_session(request)
        return ChallengeOutcome(
            status="locked_out", attempts_left=0, wait_seconds=tries.wait_seconds, result=result
        )

    return ChallengeOutcome(
        status=verdict,
        attempts_left=tries.attempts_left,
        wait_seconds=tries.wait_seconds,
        result=result,
    )
