from datetime import datetime

from sqlmodel import Field, SQLModel

from kinetype.database import UtcDateTime, utc_now


class LearnedCheck(SQLModel, table=True):
    __tablename__ = "learned_checks"

    id: int | None = Field(default=None, primary_key=True)
    user_id: int = Field(foreign_key="users.id", index=True)
    attempt_id: int = Field(foreign_key="attempts.id", unique=True)
    sample_id: int = Field(foreign_key="samples.id", unique=True)
    threshold_before: float
    threshold_after: float
    created_at: datetime = Field(default_factory=utc_now, sa_type=UtcDateTime)
