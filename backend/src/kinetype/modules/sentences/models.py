from datetime import datetime

from sqlmodel import Field, SQLModel

from kinetype.database import UtcDateTime


class Sentence(SQLModel, table=True):
    __tablename__ = "sentences"

    id: int | None = Field(default=None, primary_key=True)
    text: str = Field(unique=True)


class SentenceIssue(SQLModel, table=True):
    __tablename__ = "issued_sentences"

    user_id: int = Field(foreign_key="users.id", primary_key=True, ondelete="CASCADE")
    purpose: str = Field(primary_key=True)
    sentence_id: int = Field(foreign_key="sentences.id")
    issued_at: datetime = Field(sa_type=UtcDateTime)
