from datetime import datetime
from typing import Literal

from pydantic import BaseModel

AttemptLabel = Literal["owner", "someone_else"]
Verdict = Literal["accepted", "rejected", "too_many_typos", "not_enough_data"]


class IssuedSentence(BaseModel):
    sentence_id: int
    text: str
    max_typos: int


class ChallengeSentence(IssuedSentence):
    attempts_left: int
    wait_seconds: int


class PairComparisonView(BaseModel):
    pair_code: str
    label: str
    you_ms: float
    usual_ms: float
    spread_ms: float
    distance: float


class AttemptResult(BaseModel):
    id: int
    created_at: datetime
    score: float
    threshold: float
    accepted: bool
    label: AttemptLabel
    shared_pairs: int
    pairs_within_range: int
    pace_ratio: float | None
    pairs: list[PairComparisonView]


class ChallengeOutcome(BaseModel):
    status: Literal["verified", "rejected", "locked_out", "too_many_typos", "not_enough_data"]
    attempts_left: int
    wait_seconds: int
    attempt_id: int | None = None
    result: AttemptResult | None


class AttemptCounts(BaseModel):
    total: int
    recent: int
    recent_accepted: int
