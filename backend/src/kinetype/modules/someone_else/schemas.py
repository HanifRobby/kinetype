from pydantic import BaseModel

from kinetype.modules.challenge.schemas import AttemptResult, Verdict


class SomeoneElseOutcome(BaseModel):
    status: Verdict
    result: AttemptResult | None
