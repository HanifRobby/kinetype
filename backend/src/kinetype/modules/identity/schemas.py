from typing import Literal

from pydantic import BaseModel, Field

from kinetype.web_session import SessionStage


class Credentials(BaseModel):
    username: str = Field(pattern=r"^[a-z0-9_]{3,32}$")
    password: str = Field(min_length=8, max_length=128)


class SessionView(BaseModel):
    stage: SessionStage
    username: str | None
    enrolled: bool


class LoginResult(BaseModel):
    username: str
    next: Literal["enroll", "challenge"]
