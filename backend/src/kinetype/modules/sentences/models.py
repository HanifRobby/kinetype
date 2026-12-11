from sqlmodel import Field, SQLModel


class Sentence(SQLModel, table=True):
    __tablename__ = "sentences"

    id: int | None = Field(default=None, primary_key=True)
    text: str = Field(unique=True)
