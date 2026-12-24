from fastapi import APIRouter, Depends, Request
from sqlmodel import Session

from kinetype.database import DbSessionDep
from kinetype.modules.challenge import service
from kinetype.modules.challenge.schemas import AttemptResult, ChallengeOutcome, ChallengeSentence
from kinetype.modules.check_limits import service as check_limits_service
from kinetype.modules.enrollment.schemas import TypingSubmission
from kinetype.web_errors import (
    require_consent,
    require_daily_checks_left,
    typing_check_errors,
)
from kinetype.web_session import (
    PasswordUserIdDep,
    SessionStage,
    clear_session,
    current_stage,
    mark_verified,
)

router = APIRouter(
    prefix="/api/challenge",
    tags=["challenge"],
    dependencies=[Depends(require_consent), Depends(require_daily_checks_left)],
)


def outcome_for(
    request: Request, db: Session, user_id: int, status: str, result: AttemptResult | None
) -> ChallengeOutcome:
    tries = check_limits_service.try_state(db, user_id)
    hidden = request.app.state.public and current_stage(request) != SessionStage.VERIFIED
    return ChallengeOutcome(
        status=status,
        attempts_left=tries.attempts_left,
        wait_seconds=tries.wait_seconds,
        attempt_id=None if result is None else result.id,
        result=None if hidden else result,
    )


@router.get("")
def read_challenge(user_id: PasswordUserIdDep, db: DbSessionDep) -> ChallengeSentence:
    with typing_check_errors():
        return service.issue_challenge(db, user_id, check_limits_service.try_state(db, user_id))


@router.post("")
def submit_challenge(
    submission: TypingSubmission, request: Request, user_id: PasswordUserIdDep, db: DbSessionDep
) -> ChallengeOutcome:
    with typing_check_errors():
        verdict, result = service.check_attempt(db, user_id, submission, count_try=True)

    if verdict == "accepted":
        mark_verified(request)
        return outcome_for(request, db, user_id, "verified", result)

    tries = check_limits_service.try_state(db, user_id)
    if verdict != "too_many_typos" and tries.wait_seconds:
        clear_session(request)
        return outcome_for(request, db, user_id, "locked_out", result)

    return outcome_for(request, db, user_id, verdict, result)
