# начальные данные: админ всегда, демо-аудитории и брони если база пустая

import logging
from datetime import datetime, time, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from .config import settings
from .models import Booking, Room, User, UserRole
from .security import hash_password
from .timeutils import today_local

log = logging.getLogger("roomly.seed")

DEMO_USER_EMAIL = "student@roomly.dev"
DEMO_USER_PASSWORD = "student123"

DEMO_ROOMS = [
    dict(name="A-101", building="Building A", floor=1, capacity=120,
         equipment=["projector", "sound_system", "whiteboard"], description="Big lecture hall"),
    dict(name="A-205", building="Building A", floor=2, capacity=30,
         equipment=["projector", "whiteboard"], description="Room for seminars"),
    dict(name="A-310", building="Building A", floor=3, capacity=40,
         equipment=["projector", "whiteboard", "video_conference"], description="Room for hybrid classes"),
    dict(name="B-214", building="Building B", floor=2, capacity=25,
         equipment=["computers", "projector"], description="Computer lab"),
    dict(name="B-412", building="Building B", floor=4, capacity=8,
         equipment=["video_conference", "whiteboard"], description="Meeting room for project teams"),
    dict(name="C-001", building="Building C", floor=0, capacity=12,
         equipment=["whiteboard"], description="Coworking on the ground floor"),
]


def seed(db: Session) -> None:
    admin = db.scalar(select(User).where(User.email == settings.admin_email.lower()))
    if admin is None:
        admin = User(
            email=settings.admin_email.lower(),
            full_name="Admin",
            password_hash=hash_password(settings.admin_password),
            role=UserRole.ADMIN,
        )
        db.add(admin)
        db.commit()
        log.info("admin created: %s", admin.email)

    if not settings.seed_demo_data or db.scalar(select(Room).limit(1)) is not None:
        return

    rooms = [Room(**r) for r in DEMO_ROOMS]
    db.add_all(rooms)
    student = User(
        email=DEMO_USER_EMAIL,
        full_name="Anastasia Vdovina",
        password_hash=hash_password(DEMO_USER_PASSWORD),
    )
    db.add(student)
    db.flush()

    # пара броней на завтра чтобы расписание не было пустым
    tomorrow = today_local() + timedelta(days=1)

    def at(hour: int, minute: int = 0) -> datetime:
        return datetime.combine(tomorrow, time(hour, minute), tzinfo=settings.tz)

    by_name = {r.name: r for r in rooms}
    db.add_all([
        Booking(room=by_name["A-205"], user=admin, title="Calculus consultation", start_time=at(10), end_time=at(11, 30)),
        Booking(room=by_name["A-205"], user=student, title="Prepare for project defense", start_time=at(14), end_time=at(15)),
        Booking(room=by_name["B-412"], user=student, title="Team call", start_time=at(12), end_time=at(13)),
        Booking(room=by_name["A-101"], user=admin, title="Open lecture", start_time=at(16), end_time=at(18)),
    ])
    db.commit()
    log.info("demo data added: %d rooms, user %s", len(rooms), DEMO_USER_EMAIL)
