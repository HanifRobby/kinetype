from datetime import datetime

from pydantic import BaseModel


class ProfileSummary(BaseModel):
    username: str
    threshold: float
    profile_pairs: int
    enrolled_at: datetime


class AttemptSummary(BaseModel):
    id: int
    created_at: datetime
    score: float
    accepted: bool
