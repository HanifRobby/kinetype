from typing import Annotated

from pydantic import BaseModel, Field

from kinetype.modules.tags.service import MAX_TAGS

MAX_RAW_TAG_LENGTH = 64


class AttemptTags(BaseModel):
    tags: list[Annotated[str, Field(max_length=MAX_RAW_TAG_LENGTH)]] = Field(max_length=MAX_TAGS)
