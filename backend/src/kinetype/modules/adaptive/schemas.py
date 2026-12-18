from datetime import datetime

from pydantic import BaseModel


class AdaptiveSettingUpdate(BaseModel):
    learn_from_verified: bool


class ProfileChangeView(BaseModel):
    id: int
    attempt_id: int
    created_at: datetime
    threshold_before: float
    threshold_after: float
    sentence: str


class AdaptiveProfileState(BaseModel):
    learn_from_verified: bool
    window_size: int
    enrollment_count: int
    learned_count: int
    active_count: int
    current_threshold: float
    profile_pairs: int
    changes: list[ProfileChangeView]
