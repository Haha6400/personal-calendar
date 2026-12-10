from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = "postgresql+psycopg://calendar:calendar@localhost:5432/calendar"
    session_days: int = 30
    # Set to true when serving over HTTPS so the session cookie is only sent securely.
    cookie_secure: bool = False
    # Chat box (Gemini). Empty key = chat disabled.
    gemini_api_key: str = ""
    gemini_model: str = "gemini-3.5-flash"
    gemini_fallback_model: str = "gemini-3.5-flash-lite"   # used when the main one is overloaded or slow
    gemini_timeout_s: int = 25   # one model call; past it, the next attempt starts
    chat_per_minute: int = 15   # chat requests per user per minute

    @field_validator("database_url")
    @classmethod
    def _psycopg_driver(cls, url: str) -> str:
        """Hosted Postgres (Neon, Render, Supabase…) hands out postgres:// or postgresql:// URLs:
        point them at the psycopg 3 driver SQLAlchemy needs."""
        for prefix in ("postgres://", "postgresql://"):
            if url.startswith(prefix):
                return "postgresql+psycopg://" + url[len(prefix):]
        return url


settings = Settings()
