from pydantic import BaseModel, Field

from kinetype.modules.keystrokes.events import KeyEvent


class TypingSubmission(BaseModel):
    sentence_id: int
    typed_text: str = Field(max_length=300)
    events: list[KeyEvent] = Field(max_length=1000)


class EnrollmentStep(BaseModel):
    sentence_id: int | None
    text: str | None
    completed: int
    required: int


class EnrollmentProgress(BaseModel):
    completed: int
    required: int
    profile_ready: bool
