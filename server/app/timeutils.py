from datetime import date, datetime, time, timezone

from .config import settings


def now_utc() -> datetime:
    return datetime.now(timezone.utc)


# если пришло время без таймзоны - считаем что это время сервиса (по умолчанию мск)
def ensure_aware(value: datetime) -> datetime:
    if value.tzinfo is None or value.utcoffset() is None:
        return value.replace(tzinfo=settings.tz)
    return value


def to_local(value: datetime) -> datetime:
    return value.astimezone(settings.tz)


def today_local() -> date:
    return to_local(now_utc()).date()


# начало и конец рабочего дня, когда можно бронировать
def work_day_bounds(day: date) -> tuple[datetime, datetime]:
    start = datetime.combine(day, time(settings.work_day_start_hour), tzinfo=settings.tz)
    end = datetime.combine(day, time(settings.work_day_end_hour), tzinfo=settings.tz)
    return start, end
