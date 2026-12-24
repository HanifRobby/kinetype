from fastapi import APIRouter, Depends

from kinetype.database import DbSessionDep
from kinetype.modules.challenge import service as challenge_service
from kinetype.modules.challenge.schemas import IssuedSentence
from kinetype.modules.enrollment.schemas import TypingSubmission
from kinetype.modules.someone_else.schemas import SomeoneElseOutcome
from kinetype.web_errors import require_consent, require_daily_checks_left, typing_check_errors
from kinetype.web_session import VerifiedUserIdDep

router = APIRouter(
    prefix="/api/someone-else",
    tags=["someone-else"],
    dependencies=[Depends(require_consent), Depends(require_daily_checks_left)],
)


@router.get("")
def read_sentence(user_id: VerifiedUserIdDep, db: DbSessionDep) -> IssuedSentence:
    with typing_check_errors():
        return challenge_service.issue_sentence(db, user_id, "someone_else")


@router.post("")
def submit_attempt(
    submission: TypingSubmission, user_id: VerifiedUserIdDep, db: DbSessionDep
) -> SomeoneElseOutcome:
    with typing_check_errors():
        verdict, result = challenge_service.check_attempt(
            db, user_id, submission, label="someone_else"
        )

    return SomeoneElseOutcome(status=verdict, result=result)
