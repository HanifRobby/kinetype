from typing import Literal

from pydantic import BaseModel, Field

from kinetype.settings import INVITE_CODE_MAX_LENGTH
from kinetype.web_session import SessionStage


class Credentials(BaseModel):
    username: str = Field(pattern=r"^[a-z0-9_]{3,32}$")
    password: str = Field(min_length=8, max_length=128)


class RegistrationCredentials(Credentials):
    invite_code: str | None = Field(default=None, max_length=INVITE_CODE_MAX_LENGTH)


class SessionView(BaseModel):
    stage: SessionStage
    username: str | None
    enrolled: bool
    registration_requires_invite: bool


class LoginResult(BaseModel):
    username: str
    next: Literal["enroll", "challenge"]
