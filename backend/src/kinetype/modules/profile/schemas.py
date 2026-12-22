from datetime import datetime

from pydantic import BaseModel

from kinetype.modules.challenge.schemas import AttemptLabel


class ProfileSummary(BaseModel):
    username: str
    threshold: float
    profile_pairs: int
    enrolled_at: datetime
    attempts_total: int
    week_checks: int
    week_verified: int
    history_limit: int


class AttemptSummary(BaseModel):
    id: int
    created_at: datetime
    score: float
    accepted: bool
    tags: list[str] = []
    label: AttemptLabel
