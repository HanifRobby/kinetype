from datetime import datetime

from sqlmodel import Field, SQLModel

from kinetype.database import UtcDateTime


class CheckLimit(SQLModel, table=True):
    __tablename__ = "check_limits"

    user_id: int = Field(foreign_key="users.id", primary_key=True, ondelete="CASCADE")
    failed_checks: int = Field(default=0, sa_column_kwargs={"server_default": "0"})
    wait_until: datetime | None = Field(default=None, sa_type=UtcDateTime)
