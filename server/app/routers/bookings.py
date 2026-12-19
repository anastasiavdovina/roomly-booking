from datetime import date
from enum import StrEnum
from typing import Annotated

from fastapi import APIRouter, Query, status
from sqlalchemy import or_, select

from ..deps import AdminUser, CurrentUser, DbSession
from ..models import Booking, BookingStatus
from ..schemas import BookingCreate, BookingOut
from ..services import bookings as service
from ..timeutils import now_utc, work_day_bounds

router = APIRouter(prefix="/api/bookings", tags=["Bookings"])
admin_router = APIRouter(prefix="/api/admin", tags=["Admin"])


class Scope(StrEnum):
    UPCOMING = "upcoming"
    PAST = "past"
    ALL = "all"


@router.post("", response_model=BookingOut, status_code=status.HTTP_201_CREATED, summary="Book a room")
def create_booking(data: BookingCreate, db: DbSession, user: CurrentUser):
    return BookingOut.from_model(service.create_booking(db, user, data))


@router.get("/my", response_model=list[BookingOut], summary="My bookings")
def my_bookings(
    db: DbSession,
    user: CurrentUser,
    scope: Annotated[Scope, Query(description="upcoming or past (finished + cancelled) or all")] = Scope.UPCOMING,
):
    now = now_utc()
    stmt = select(Booking).where(Booking.user_id == user.id)
    if scope == Scope.UPCOMING:
        stmt = stmt.where(Booking.status == BookingStatus.ACTIVE, Booking.end_time > now).order_by(Booking.start_time)
    elif scope == Scope.PAST:
        stmt = stmt.where(or_(Booking.status == BookingStatus.CANCELLED, Booking.end_time <= now)).order_by(
            Booking.start_time.desc()
        )
    else:
        stmt = stmt.order_by(Booking.start_time.desc())
    return [BookingOut.from_model(b) for b in db.scalars(stmt)]


@router.get("/{booking_id}", response_model=BookingOut, summary="Booking by id")
def get_booking(booking_id: int, db: DbSession, user: CurrentUser):
    return BookingOut.from_model(service.get_booking_for(db, user, booking_id))


@router.post("/{booking_id}/cancel", response_model=BookingOut, summary="Cancel booking")
def cancel_booking(booking_id: int, db: DbSession, user: CurrentUser):
    return BookingOut.from_model(service.cancel_booking(db, user, booking_id))


@admin_router.get("/bookings", response_model=list[BookingOut], summary="All bookings (admin)")
def all_bookings(
    db: DbSession,
    _admin: AdminUser,
    day: Annotated[date | None, Query(alias="date")] = None,
    room_id: int | None = None,
    user_id: int | None = None,
    booking_status: Annotated[BookingStatus | None, Query(alias="status")] = None,
    limit: Annotated[int, Query(ge=1, le=1000)] = 200,
):
    stmt = select(Booking).order_by(Booking.start_time).limit(limit)
    if day is not None:
        day_start, day_end = work_day_bounds(day)
        stmt = stmt.where(Booking.start_time < day_end, Booking.end_time > day_start)
    if room_id is not None:
        stmt = stmt.where(Booking.room_id == room_id)
    if user_id is not None:
        stmt = stmt.where(Booking.user_id == user_id)
    if booking_status is not None:
        stmt = stmt.where(Booking.status == booking_status)
    return [BookingOut.from_model(b) for b in db.scalars(stmt)]
