from functools import lru_cache
from pathlib import Path
from typing import Self

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

PUBLIC_KEY_LENGTH = 32
INVITE_CODE_MAX_LENGTH = 128
PLACEHOLDER_KEYS = {"change-me", "ci-only-not-secret", "test", "migration-test"}


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_prefix="KINETYPE_",
        env_file=".env",
        env_ignore_empty=True,
        hide_input_in_errors=True,
    )

    secret_key: str = Field(min_length=1)
    database_url: str = "sqlite:///./kinetype.db"
    frontend_dist: Path | None = None
    public: bool = False
    invite_code: str | None = Field(default=None, max_length=INVITE_CODE_MAX_LENGTH)

    @model_validator(mode="after")
    def require_own_secrets_in_public(self) -> Self:
        if self.public and (
            len(self.secret_key) < PUBLIC_KEY_LENGTH or self.secret_key in PLACEHOLDER_KEYS
        ):
            raise ValueError(
                f"KINETYPE_PUBLIC needs a KINETYPE_SECRET_KEY of {PUBLIC_KEY_LENGTH} or more "
                "characters that is not a placeholder"
            )

        if self.public and not self.invite_code:
            raise ValueError("KINETYPE_PUBLIC needs KINETYPE_INVITE_CODE")

        return self


@lru_cache
def get_settings() -> Settings:
    return Settings()
