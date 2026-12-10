from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = "postgresql+psycopg://calendar:calendar@localhost:5432/calendar"
    session_days: int = 30
    # Set to true when serving over HTTPS so the session cookie is only sent securely.
    cookie_secure: bool = False


settings = Settings()
