from datetime import datetime
from typing import Any

from sqlalchemy import JSON, String
from sqlmodel import Field, SQLModel

from kinetype.database import UtcDateTime, utc_now
from kinetype.modules.challenge.schemas import AttemptLabel


class Attempt(SQLModel, table=True):
    __tablename__ = "attempts"

    id: int | None = Field(default=None, primary_key=True)
    user_id: int = Field(foreign_key="users.id", index=True)
    sample_id: int = Field(foreign_key="samples.id", unique=True)
    score: float
    threshold: float
    accepted: bool
    label: AttemptLabel = Field(
        default="owner", sa_type=String, sa_column_kwargs={"server_default": "owner"}
    )
    details: dict[str, Any] = Field(sa_type=JSON)
    created_at: datetime = Field(default_factory=utc_now, sa_type=UtcDateTime)
