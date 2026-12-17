from pydantic import BaseModel


class AttemptTags(BaseModel):
    tags: list[str]
