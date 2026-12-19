from datetime import date, datetime
from enum import StrEnum
from typing import Annotated, Literal

from pydantic import (
    AfterValidator,
    BaseModel,
    ConfigDict,
    EmailStr,
    Field,
    PlainSerializer,
    StringConstraints,
    field_validator,
    model_validator,
)

from .models import Booking, BookingStatus, UserRole
from .timeutils import ensure_aware, to_local

# на входе время без таймзоны = время сервиса
# на выходе всегда отдаем в таймзоне сервиса, типа 2026-12-16T10:00:00+03:00
LocalDateTime = Annotated[
    datetime,
    AfterValidator(ensure_aware),
    PlainSerializer(lambda v: to_local(v).replace(microsecond=0).isoformat(), return_type=str),
]

Email = Annotated[EmailStr, AfterValidator(lambda v: v.lower())]


class Equipment(StrEnum):
    PROJECTOR = "projector"
    WHITEBOARD = "whiteboard"
    COMPUTERS = "computers"
    VIDEO_CONFERENCE = "video_conference"
    SOUND_SYSTEM = "sound_system"


EQUIPMENT_LABELS: dict[Equipment, str] = {
    Equipment.PROJECTOR: "Projector",
    Equipment.WHITEBOARD: "Whiteboard",
    Equipment.COMPUTERS: "Computers",
    Equipment.VIDEO_CONFERENCE: "Video call",
    Equipment.SOUND_SYSTEM: "Sound system",
}


# --- пользователи ---


class UserCreate(BaseModel):
    email: Email
    full_name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=100)]
    password: str = Field(min_length=8, max_length=72)

    @field_validator("password")
    @classmethod
    def password_strength(cls, v: str) -> str:
        # bcrypt берет только первые 72 байта
        if len(v.encode()) > 72:
            raise ValueError("Password is too long")
        if not any(c.isalpha() for c in v) or not any(c.isdigit() for c in v):
            raise ValueError("Password must have at least one letter and one digit")
        return v


class LoginRequest(BaseModel):
    email: Email
    password: str = Field(min_length=1, max_length=72)


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    email: str
    full_name: str
    role: UserRole
    created_at: LocalDateTime


class TokenResponse(BaseModel):
    access_token: str
    token_type: Literal["bearer"] = "bearer"
    expires_in: int = Field(description="token lifetime in seconds")
    user: UserOut


# --- аудитории ---

RoomName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=50)]
Building = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
Description = Annotated[str, StringConstraints(strip_whitespace=True, max_length=500)]


def _unique_equipment(v: list[Equipment] | None) -> list[Equipment] | None:
    return None if v is None else list(dict.fromkeys(v))


class RoomCreate(BaseModel):
    name: RoomName
    building: Building
    floor: int = Field(ge=-5, le=100)
    capacity: int = Field(ge=1, le=1000)
    equipment: list[Equipment] = Field(default_factory=list)
    description: Description | None = None

    _dedupe = field_validator("equipment")(_unique_equipment)


class RoomUpdate(BaseModel):
    name: RoomName | None = None
    building: Building | None = None
    floor: int | None = Field(default=None, ge=-5, le=100)
    capacity: int | None = Field(default=None, ge=1, le=1000)
    equipment: list[Equipment] | None = None
    description: Description | None = None
    is_active: bool | None = None

    _dedupe = field_validator("equipment")(_unique_equipment)

    # null можно только для description
    @model_validator(mode="after")
    def no_nulls_for_required(self):
        for field in ("name", "building", "floor", "capacity", "equipment", "is_active"):
            if field in self.model_fields_set and getattr(self, field) is None:
                raise ValueError(f"{field} can't be empty")
        return self


class RoomOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    building: str
    floor: int
    capacity: int
    equipment: list[Equipment]
    description: str | None
    is_active: bool


# --- брони ---


class BookingCreate(BaseModel):
    room_id: int = Field(gt=0)
    title: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
    start_time: LocalDateTime
    end_time: LocalDateTime

    @model_validator(mode="after")
    def end_after_start(self):
        if self.end_time <= self.start_time:
            raise ValueError("End time must be after start time")
        return self


class BookingOut(BaseModel):
    id: int
    room_id: int
    room_name: str
    user_id: int
    user_name: str
    title: str
    start_time: LocalDateTime
    end_time: LocalDateTime
    status: BookingStatus
    created_at: LocalDateTime
    cancelled_at: LocalDateTime | None

    @classmethod
    def from_model(cls, b: Booking) -> "BookingOut":
        return cls(
            id=b.id,
            room_id=b.room_id,
            room_name=b.room.name,
            user_id=b.user_id,
            user_name=b.user.full_name,
            title=b.title,
            start_time=b.start_time,
            end_time=b.end_time,
            status=b.status,
            created_at=b.created_at,
            cancelled_at=b.cancelled_at,
        )


class RoomSchedule(BaseModel):
    room: RoomOut
    date: date
    day_start: LocalDateTime
    day_end: LocalDateTime
    bookings: list[BookingOut]


# --- meta ---


class EquipmentOption(BaseModel):
    value: Equipment
    label: str


class MetaOut(BaseModel):
    timezone: str
    today: date
    work_day_start_hour: int
    work_day_end_hour: int
    min_booking_minutes: int
    max_booking_minutes: int
    booking_step_minutes: int
    max_days_ahead: int
    equipment: list[EquipmentOption]
