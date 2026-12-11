from datetime import datetime
from typing import Any

from sqlalchemy import JSON, CheckConstraint
from sqlmodel import Field, SQLModel

from kinetype.database import UtcDateTime, utc_now


class Sample(SQLModel, table=True):
    __tablename__ = "samples"
    __table_args__ = (CheckConstraint("purpose IN ('enroll', 'challenge')"),)

    id: int | None = Field(default=None, primary_key=True)
    user_id: int = Field(foreign_key="users.id", index=True)
    sentence_id: int = Field(foreign_key="sentences.id")
    purpose: str
    typed_text: str
    events: list[dict[str, Any]] = Field(sa_type=JSON)
    created_at: datetime = Field(default_factory=utc_now, sa_type=UtcDateTime)
