from fastapi import APIRouter, HTTPException, Request, status

from kinetype.database import DbSessionDep
from kinetype.modules.challenge import service as challenge_service
from kinetype.modules.enrollment.schemas import TypingSubmission
from kinetype.modules.keystrokes.events import InvalidEventsError
from kinetype.modules.someone_else.schemas import SomeoneElseOutcome, SomeoneElseSentence
from kinetype.web_session import (
    SOMEONE_ELSE_SENTENCE_KEY,
    VerifiedUserIdDep,
    forget_challenge_sentence,
    issued_challenge_sentence,
    remember_challenge_sentence,
)

router = APIRouter(prefix="/api/someone-else", tags=["someone-else"])


@router.get("")
def read_sentence(
    request: Request, user_id: VerifiedUserIdDep, db: DbSessionDep
) -> SomeoneElseSentence:
    challenge = challenge_service.issue_challenge(db, user_id, attempts_left=0)
    remember_challenge_sentence(request, challenge.sentence_id, SOMEONE_ELSE_SENTENCE_KEY)
    return SomeoneElseSentence(**challenge.model_dump(exclude={"attempts_left"}))


@router.post("")
def submit_attempt(
    submission: TypingSubmission, request: Request, user_id: VerifiedUserIdDep, db: DbSessionDep
) -> SomeoneElseOutcome:
    try:
        verdict, result = challenge_service.check_attempt(
            db,
            user_id,
            submission,
            issued_challenge_sentence(request, SOMEONE_ELSE_SENTENCE_KEY),
            label="someone_else",
        )
    except challenge_service.SentenceNotIssuedError as error:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="Sentence was not issued"
        ) from error
    except InvalidEventsError as error:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=error.reason
        ) from error

    if verdict != "too_many_typos":
        forget_challenge_sentence(request, SOMEONE_ELSE_SENTENCE_KEY)

    return SomeoneElseOutcome(status=verdict, result=result)
