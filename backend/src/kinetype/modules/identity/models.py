from datetime import datetime

from sqlmodel import Field, SQLModel

from kinetype.database import UtcDateTime, utc_now


class User(SQLModel, table=True):
    __tablename__ = "users"

    id: int | None = Field(default=None, primary_key=True)
    username: str = Field(unique=True, index=True)
    password_hash: str
    threshold: float | None = None
    learn_from_verified: bool = Field(default=False, sa_column_kwargs={"server_default": "0"})
    session_version: int = Field(default=0, sa_column_kwargs={"server_default": "0"})
    consented_at: datetime | None = Field(default=None, sa_type=UtcDateTime)
    consent_version: str | None = None
    created_at: datetime = Field(default_factory=utc_now, sa_type=UtcDateTime)
