from typing import Literal

from pydantic import BaseModel

from kinetype.modules.challenge.schemas import AttemptResult


class SomeoneElseSentence(BaseModel):
    sentence_id: int
    text: str
    max_typos: int


class SomeoneElseOutcome(BaseModel):
    status: Literal["accepted", "rejected", "too_many_typos", "not_enough_data"]
    result: AttemptResult | None
