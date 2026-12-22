from fastapi import APIRouter, Depends, Request

from kinetype.database import DbSessionDep
from kinetype.modules.challenge import service as challenge_service
from kinetype.modules.challenge.schemas import IssuedSentence
from kinetype.modules.enrollment.schemas import TypingSubmission
from kinetype.modules.someone_else.schemas import SomeoneElseOutcome
from kinetype.web_errors import require_daily_checks_left, typing_check_errors
from kinetype.web_session import (
    SOMEONE_ELSE_SENTENCE_KEY,
    VerifiedUserIdDep,
    forget_challenge_sentence,
    issued_challenge_sentence,
    remember_challenge_sentence,
)

router = APIRouter(
    prefix="/api/someone-else",
    tags=["someone-else"],
    dependencies=[Depends(require_daily_checks_left)],
)


@router.get("")
def read_sentence(request: Request, user_id: VerifiedUserIdDep, db: DbSessionDep) -> IssuedSentence:
    with typing_check_errors():
        sentence = challenge_service.issue_sentence(db, user_id)

    remember_challenge_sentence(request, sentence.sentence_id, SOMEONE_ELSE_SENTENCE_KEY)
    return sentence


@router.post("")
def submit_attempt(
    submission: TypingSubmission, request: Request, user_id: VerifiedUserIdDep, db: DbSessionDep
) -> SomeoneElseOutcome:
    with typing_check_errors():
        verdict, result = challenge_service.check_attempt(
            db,
            user_id,
            submission,
            issued_challenge_sentence(request, SOMEONE_ELSE_SENTENCE_KEY),
            label="someone_else",
        )

    if verdict != "too_many_typos":
        forget_challenge_sentence(request, SOMEONE_ELSE_SENTENCE_KEY)

    return SomeoneElseOutcome(status=verdict, result=result)
