# логика бронирования: проверка интервала, пересечения, создание и отмена

import threading
from datetime import datetime, timedelta

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..config import settings
from ..models import Booking, BookingStatus, Room, User, UserRole
from ..schemas import BookingCreate
from ..timeutils import now_utc, to_local, work_day_bounds

# проверка пересечений + вставка под локом, чтобы два запроса одновременно не заняли одно время
_booking_lock = threading.Lock()


def _bad_request(message: str) -> HTTPException:
    return HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=message)


# кидает 400 если интервал нельзя бронировать
def validate_interval(start: datetime, end: datetime, now: datetime | None = None) -> None:
    now = now or now_utc()
    s = settings

    if end <= start:
        raise _bad_request("End time must be after start time")
    if start <= now:
        raise _bad_request("Can't book a room in the past")
    if start > now + timedelta(days=s.max_days_ahead):
        raise _bad_request(f"You can book max {s.max_days_ahead} days ahead")

    minutes = (end - start).total_seconds() / 60
    if minutes < s.min_booking_minutes:
        raise _bad_request(f"Booking must be at least {s.min_booking_minutes} minutes")
    if minutes > s.max_booking_minutes:
        raise _bad_request(f"Booking can't be longer than {s.max_booking_minutes // 60} hours")

    local_start, local_end = to_local(start), to_local(end)
    for t in (local_start, local_end):
        if t.minute % s.booking_step_minutes or t.second or t.microsecond:
            raise _bad_request(f"Start and end time must be multiple of {s.booking_step_minutes} minutes")

    day_start, day_end = work_day_bounds(local_start.date())
    if local_start < day_start or local_end > day_end:
        raise _bad_request(
            f"Rooms can be booked only from {s.work_day_start_hour:02d}:00 to {s.work_day_end_hour:02d}:00"
        )


def find_conflict(db: Session, room_id: int, start: datetime, end: datetime) -> Booking | None:
    stmt = (
        select(Booking)
        .where(
            Booking.room_id == room_id,
            Booking.status == BookingStatus.ACTIVE,
            Booking.start_time < end,
            Booking.end_time > start,
        )
        .order_by(Booking.start_time)
        .limit(1)
    )
    return db.scalars(stmt).first()


def busy_room_ids(db: Session, start: datetime, end: datetime) -> set[int]:
    stmt = select(Booking.room_id).where(
        Booking.status == BookingStatus.ACTIVE,
        Booking.start_time < end,
        Booking.end_time > start,
    )
    return set(db.scalars(stmt).all())


def create_booking(db: Session, user: User, data: BookingCreate) -> Booking:
    room = db.get(Room, data.room_id)
    if room is None or not room.is_active:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Room not found")

    validate_interval(data.start_time, data.end_time)

    with _booking_lock:
        conflict = find_conflict(db, room.id, data.start_time, data.end_time)
        if conflict is not None:
            s, e = to_local(conflict.start_time), to_local(conflict.end_time)
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Room {room.name} is already booked from {s:%H:%M} to {e:%H:%M} please choose another time",
            )
        booking = Booking(
            room_id=room.id,
            user_id=user.id,
            title=data.title,
            start_time=data.start_time,
            end_time=data.end_time,
        )
        db.add(booking)
        db.commit()
        db.refresh(booking)
    return booking


def get_booking_for(db: Session, user: User, booking_id: int) -> Booking:
    booking = db.get(Booking, booking_id)
    # чужую бронь не показываем вообще, поэтому 404 а не 403
    if booking is None or (booking.user_id != user.id and user.role != UserRole.ADMIN):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Booking not found")
    return booking


def cancel_booking(db: Session, user: User, booking_id: int) -> Booking:
    booking = get_booking_for(db, user, booking_id)
    if booking.status == BookingStatus.CANCELLED:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Booking is already cancelled")

    now = now_utc()
    if user.role != UserRole.ADMIN and booking.start_time <= now:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="You can't cancel booking that already started or finished",
        )
    if booking.end_time <= now:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Booking is already finished")

    # soft cancel - бронь остается в истории
    booking.status = BookingStatus.CANCELLED
    booking.cancelled_at = now
    db.commit()
    db.refresh(booking)
    return booking
