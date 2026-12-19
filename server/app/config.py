from zoneinfo import ZoneInfo

from pydantic_settings import BaseSettings, SettingsConfigDict


# настройки берутся из переменных окружения или из .env
class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    database_url: str = "sqlite:///./roomly.db"

    jwt_secret: str = "dev-only-secret-change-me-in-production-0123456789"
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 120
    bcrypt_rounds: int = 12

    cors_origins: list[str] = ["http://localhost:5173", "http://127.0.0.1:5173"]

    # правила бронирования
    app_timezone: str = "Europe/Moscow"
    work_day_start_hour: int = 8
    work_day_end_hour: int = 22
    min_booking_minutes: int = 15
    max_booking_minutes: int = 240
    booking_step_minutes: int = 15
    max_days_ahead: int = 30

    # admin + demo data
    admin_email: str = "admin@roomly.dev"
    admin_password: str = "admin12345"
    seed_demo_data: bool = True

    @property
    def tz(self) -> ZoneInfo:
        return ZoneInfo(self.app_timezone)


settings = Settings()
