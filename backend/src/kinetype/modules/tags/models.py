from sqlmodel import Field, SQLModel


class AttemptTag(SQLModel, table=True):
    __tablename__ = "attempt_tags"

    id: int | None = Field(default=None, primary_key=True)
    user_id: int = Field(foreign_key="users.id", index=True)
    attempt_id: int = Field(foreign_key="attempts.id", index=True)
    tag: str
