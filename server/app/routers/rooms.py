from datetime import date
from typing import Annotated

from fastapi import APIRouter, HTTPException, Query, Response, status
from sqlalchemy import func, select

from ..deps import AdminUser, CurrentUser, DbSession
from ..models import Booking, BookingStatus, Room, UserRole
from ..schemas import BookingOut, Equipment, LocalDateTime, RoomCreate, RoomOut, RoomSchedule, RoomUpdate
from ..services.bookings import busy_room_ids, validate_interval
from ..timeutils import now_utc, today_local, work_day_bounds

router = APIRouter(prefix="/api/rooms", tags=["Rooms"])

EquipmentFilter = Annotated[list[Equipment], Query(description="room must have all of this equipment")]


def _filter_rooms(rooms: list[Room], equipment: list[Equipment]) -> list[Room]:
    needed = set(equipment)
    return [r for r in rooms if needed <= set(r.equipment)]


def _get_room(db, room_id: int, include_inactive: bool = False) -> Room:
    room = db.get(Room, room_id)
    if room is None or (not room.is_active and not include_inactive):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Room not found")
    return room


@router.get("", response_model=list[RoomOut], summary="List rooms with filters")
def list_rooms(
    db: DbSession,
    user: CurrentUser,
    q: Annotated[str | None, Query(max_length=100, description="search in name, building and description")] = None,
    min_capacity: Annotated[int | None, Query(ge=1, le=1000)] = None,
    equipment: EquipmentFilter = [],
    include_inactive: Annotated[bool, Query(description="show disabled rooms too (admin only)")] = False,
):
    stmt = select(Room).order_by(Room.building, Room.name)
    if not (include_inactive and user.role == UserRole.ADMIN):
        stmt = stmt.where(Room.is_active.is_(True))
    if min_capacity is not None:
        stmt = stmt.where(Room.capacity >= min_capacity)
    rooms = _filter_rooms(list(db.scalars(stmt)), equipment)
    if q and q.strip():
        # ищем в питоне, потому что lower() в sqlite не понимает кириллицу
        needle = q.strip().casefold()
        rooms = [r for r in rooms if needle in f"{r.name} {r.building} {r.description or ''}".casefold()]
    return rooms


@router.get("/available", response_model=list[RoomOut], summary="Free rooms for time interval")
def available_rooms(
    db: DbSession,
    _user: CurrentUser,
    start: Annotated[LocalDateTime, Query(description="start, for example 2026-12-16T10:00")],
    end: Annotated[LocalDateTime, Query(description="end, for example 2026-12-16T11:30")],
    min_capacity: Annotated[int | None, Query(ge=1, le=1000)] = None,
    equipment: EquipmentFilter = [],
):
    validate_interval(start, end)
    busy = busy_room_ids(db, start, end)
    stmt = select(Room).where(Room.is_active.is_(True)).order_by(Room.capacity, Room.name)
    if min_capacity is not None:
        stmt = stmt.where(Room.capacity >= min_capacity)
    rooms = [r for r in db.scalars(stmt) if r.id not in busy]
    return _filter_rooms(rooms, equipment)


@router.get("/{room_id}", response_model=RoomOut, summary="Room by id")
def get_room(room_id: int, db: DbSession, user: CurrentUser):
    return _get_room(db, room_id, include_inactive=user.role == UserRole.ADMIN)


@router.get("/{room_id}/schedule", response_model=RoomSchedule, summary="Room schedule for a day")
def room_schedule(
    room_id: int,
    db: DbSession,
    _user: CurrentUser,
    day: Annotated[date | None, Query(alias="date", description="date, today by default")] = None,
):
    room = _get_room(db, room_id)
    day = day or today_local()
    day_start, day_end = work_day_bounds(day)
    stmt = (
        select(Booking)
        .where(
            Booking.room_id == room.id,
            Booking.status == BookingStatus.ACTIVE,
            Booking.start_time < day_end,
            Booking.end_time > day_start,
        )
        .order_by(Booking.start_time)
    )
    return RoomSchedule(
        room=RoomOut.model_validate(room),
        date=day,
        day_start=day_start,
        day_end=day_end,
        bookings=[BookingOut.from_model(b) for b in db.scalars(stmt)],
    )


# --- управление аудиториями, только админ ---


def _ensure_unique_name(db, name: str, exclude_id: int | None = None) -> None:
    # case insensitive, тоже в питоне из-за кириллицы
    target = name.casefold()
    existing = next((r for r in db.scalars(select(Room)) if r.name.casefold() == target), None)
    if existing is not None and existing.id != exclude_id:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=f"Room {name} already exists")


@router.post("", response_model=RoomOut, status_code=status.HTTP_201_CREATED, summary="Create room (admin)")
def create_room(data: RoomCreate, db: DbSession, _admin: AdminUser):
    _ensure_unique_name(db, data.name)
    room = Room(**data.model_dump())
    db.add(room)
    db.commit()
    db.refresh(room)
    return room


@router.patch("/{room_id}", response_model=RoomOut, summary="Update room (admin)")
def update_room(room_id: int, data: RoomUpdate, db: DbSession, _admin: AdminUser):
    room = _get_room(db, room_id, include_inactive=True)
    changes = data.model_dump(exclude_unset=True)
    if "name" in changes:
        _ensure_unique_name(db, changes["name"], exclude_id=room.id)
    for field, value in changes.items():
        setattr(room, field, value)
    db.commit()
    db.refresh(room)
    return room


@router.delete("/{room_id}", status_code=status.HTTP_204_NO_CONTENT, summary="Disable room (admin)")
def deactivate_room(room_id: int, db: DbSession, _admin: AdminUser):
    room = _get_room(db, room_id)
    upcoming = db.scalar(
        select(func.count(Booking.id)).where(
            Booking.room_id == room.id,
            Booking.status == BookingStatus.ACTIVE,
            Booking.end_time > now_utc(),
        )
    )
    if upcoming:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Room has upcoming bookings ({upcoming}), cancel them first",
        )
    room.is_active = False
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
