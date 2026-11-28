"""Typed runtime settings loaded from environment variables (SSOT: .env.example)."""

from functools import lru_cache
from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    auth_mode: Literal["demo_sandbox", "token"] = "demo_sandbox"
    api_auth_token: str = ""
    database_url: str = "postgresql://postgres:postgres@localhost:5432/screen_to_sop"
    enable_db_persistence: bool = False
    db_pool_max_size: int = 3

    gemini_api_key: str = ""
    gemini_fast_model: str = "gemini-2.5-flash-lite"
    gemini_complex_model: str = "gemini-2.5-flash"
    gemini_fallback_model: str = "gemini-2.0-flash-lite"

    allowed_origins: str = "http://localhost:3000"
    max_keyframes_per_run: int = 14
    max_frame_bytes: int = 307_200
    rate_limit_per_min: int = 10
    rate_limit_per_day: int = 30
    ip_hash_salt: str = "dev-salt-change-in-production"

    @property
    def cors_origins(self) -> list[str]:
        return [origin.strip() for origin in self.allowed_origins.split(",") if origin.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
