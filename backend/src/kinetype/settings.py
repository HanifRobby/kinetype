from functools import lru_cache
from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="KINETYPE_", env_file=".env")

    secret_key: str = Field(min_length=1)
    database_url: str = "sqlite:///./kinetype.db"
    frontend_dist: Path | None = None


@lru_cache
def get_settings() -> Settings:
    return Settings()
