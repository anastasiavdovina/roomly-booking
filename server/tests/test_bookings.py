from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta

import pytest

from app.database import SessionLocal
from app.models import Booking
from app.timeutils import now_utc

from .conftest import slot


def book(client, headers, room_id, start, end, title="Meeting"):
    return client.post(
        "/api/bookings",
        json={"room_id": room_id, "title": title, "start_time": start, "end_time": end},
        headers=headers,
    )


def test_create_booking(client, user_headers, room):
    r = book(client, user_headers, room["id"], slot(10), slot(11, 30), title="Algorithms seminar")
    assert r.status_code == 201, r.text
    body = r.json()
    assert body["room_name"] == "A-205"
    assert body["user_name"] == "Ivan Ivanov"
    assert body["status"] == "active"
    assert body["start_time"] == slot(10)
    assert body["end_time"] == slot(11, 30)


def test_naive_time_is_interpreted_in_service_timezone(client, user_headers, room):
    naive_start = slot(10)[:16]  # "YYYY-MM-DDT10:00" без таймзоны
    naive_end = slot(11)[:16]
    r = book(client, user_headers, room["id"], naive_start, naive_end)
    assert r.status_code == 201, r.text
    assert r.json()["start_time"] == slot(10)


def test_utc_input_is_converted(client, user_headers, room):
    start = slot(10)
    from datetime import datetime, timezone

    utc_start = datetime.fromisoformat(start).astimezone(timezone.utc).isoformat()
    utc_end = datetime.fromisoformat(slot(11)).astimezone(timezone.utc).isoformat()
    r = book(client, user_headers, room["id"], utc_start, utc_end)
    assert r.status_code == 201, r.text
    assert r.json()["start_time"] == start


@pytest.mark.parametrize(
    ("start", "end"),
    [
        ((10, 0), (11, 0)),   # тот же интервал
        ((10, 30), (11, 30)), # пересекается справа
        ((9, 30), (10, 15)),  # пересекается слева
        ((9, 0), (12, 0)),    # накрывает целиком
        ((10, 15), (10, 45)), # внутри
    ],
)
def test_overlapping_booking_rejected(client, user_headers, other_headers, room, start, end):
    assert book(client, user_headers, room["id"], slot(10), slot(11)).status_code == 201
    r = book(client, other_headers, room["id"], slot(*start), slot(*end))
    assert r.status_code == 409
    assert "already booked" in r.json()["detail"]


def test_adjacent_bookings_allowed(client, user_headers, other_headers, room):
    assert book(client, user_headers, room["id"], slot(10), slot(11)).status_code == 201
    assert book(client, other_headers, room["id"], slot(11), slot(12)).status_code == 201
    assert book(client, other_headers, room["id"], slot(9), slot(10)).status_code == 201


def test_cancelled_booking_frees_slot(client, user_headers, other_headers, room):
    booking = book(client, user_headers, room["id"], slot(10), slot(11)).json()
    assert client.post(f"/api/bookings/{booking['id']}/cancel", headers=user_headers).status_code == 200
    assert book(client, other_headers, room["id"], slot(10), slot(11)).status_code == 201


@pytest.mark.parametrize(
    ("start", "end", "fragment"),
    [
        (slot(10, days=-1), slot(11, days=-1), "in the past"),
        (slot(10, days=45), slot(11, days=45), "days ahead"),
        (slot(10), slot(10, 10), "at least"),
        (slot(10), slot(15), "longer than"),
        (slot(10, 5), slot(11, 5), "multiple of"),
        (slot(7), slot(9), "08:00"),
        (slot(21), slot(23), "22:00"),
    ],
)
def test_booking_rules(client, user_headers, room, start, end, fragment):
    r = book(client, user_headers, room["id"], start, end)
    assert r.status_code == 400, r.text
    assert fragment in r.json()["detail"]


def test_end_before_start_is_validation_error(client, user_headers, room):
    r = book(client, user_headers, room["id"], slot(11), slot(10))
    assert r.status_code == 422
    assert "after start" in r.json()["errors"][0]["message"]


def test_booking_unknown_room(client, user_headers):
    assert book(client, user_headers, 999, slot(10), slot(11)).status_code == 404


def test_my_bookings_scopes(client, user_headers, other_headers, room):
    b1 = book(client, user_headers, room["id"], slot(10), slot(11), title="First").json()
    book(client, user_headers, room["id"], slot(12), slot(13), title="Second")
    book(client, other_headers, room["id"], slot(14), slot(15), title="Not mine")
    client.post(f"/api/bookings/{b1['id']}/cancel", headers=user_headers)

    upcoming = client.get("/api/bookings/my", headers=user_headers).json()
    assert [b["title"] for b in upcoming] == ["Second"]
    past = client.get("/api/bookings/my?scope=past", headers=user_headers).json()
    assert [b["title"] for b in past] == ["First"]
    assert len(client.get("/api/bookings/my?scope=all", headers=user_headers).json()) == 2


def test_cannot_cancel_foreign_booking(client, user_headers, other_headers, room):
    booking = book(client, user_headers, room["id"], slot(10), slot(11)).json()
    assert client.post(f"/api/bookings/{booking['id']}/cancel", headers=other_headers).status_code == 404
    assert client.get(f"/api/bookings/{booking['id']}", headers=other_headers).status_code == 404


def test_cancel_twice(client, user_headers, room):
    booking = book(client, user_headers, room["id"], slot(10), slot(11)).json()
    assert client.post(f"/api/bookings/{booking['id']}/cancel", headers=user_headers).status_code == 200
    assert client.post(f"/api/bookings/{booking['id']}/cancel", headers=user_headers).status_code == 409


def test_cannot_cancel_started_booking(client, user_headers, room):
    booking = book(client, user_headers, room["id"], slot(10), slot(11)).json()
    # двигаем бронь в прошлое прямо в базе
    with SessionLocal() as db:
        b = db.get(Booking, booking["id"])
        b.start_time = now_utc() - timedelta(minutes=30)
        b.end_time = now_utc() + timedelta(minutes=30)
        db.commit()
    r = client.post(f"/api/bookings/{booking['id']}/cancel", headers=user_headers)
    assert r.status_code == 409


def test_admin_can_cancel_any_booking(client, user_headers, admin_headers, room):
    booking = book(client, user_headers, room["id"], slot(10), slot(11)).json()
    r = client.post(f"/api/bookings/{booking['id']}/cancel", headers=admin_headers)
    assert r.status_code == 200
    assert r.json()["status"] == "cancelled"


def test_room_schedule(client, user_headers, room):
    book(client, user_headers, room["id"], slot(14), slot(15), title="Later")
    book(client, user_headers, room["id"], slot(9), slot(10), title="Earlier")
    book(client, user_headers, room["id"], slot(9, days=2), slot(10, days=2), title="Other day")
    day = slot(9)[:10]
    r = client.get(f"/api/rooms/{room['id']}/schedule?date={day}", headers=user_headers)
    assert r.status_code == 200
    body = r.json()
    assert body["date"] == day
    assert [b["title"] for b in body["bookings"]] == ["Earlier", "Later"]
    assert body["day_start"] == slot(8)
    assert body["day_end"] == slot(22)


def test_available_rooms(client, admin_headers, user_headers, room):
    other = client.post(
        "/api/rooms",
        json={"name": "B-412", "building": "Building B", "floor": 4, "capacity": 8, "equipment": ["whiteboard"]},
        headers=admin_headers,
    ).json()
    book(client, user_headers, room["id"], slot(10), slot(11))

    params = {"start": slot(10, 30), "end": slot(11, 30)}
    names = [r["name"] for r in client.get("/api/rooms/available", params=params, headers=user_headers).json()]
    assert names == ["B-412"]

    params = {"start": slot(11), "end": slot(12)}
    names = [r["name"] for r in client.get("/api/rooms/available", params=params, headers=user_headers).json()]
    assert set(names) == {"A-205", "B-412"}

    params |= {"min_capacity": 20}
    names = [r["name"] for r in client.get("/api/rooms/available", params=params, headers=user_headers).json()]
    assert names == ["A-205"]
    assert other["id"]

    r = client.get("/api/rooms/available", params={"start": slot(11), "end": slot(10)}, headers=user_headers)
    assert r.status_code == 400


def test_admin_bookings_list(client, user_headers, other_headers, admin_headers, room):
    book(client, user_headers, room["id"], slot(10), slot(11))
    book(client, other_headers, room["id"], slot(12), slot(13))
    book(client, other_headers, room["id"], slot(12, days=2), slot(13, days=2))

    assert client.get("/api/admin/bookings", headers=user_headers).status_code == 403
    all_ = client.get("/api/admin/bookings", headers=admin_headers).json()
    assert len(all_) == 3
    day = slot(10)[:10]
    assert len(client.get(f"/api/admin/bookings?date={day}", headers=admin_headers).json()) == 2


def test_parallel_bookings_do_not_double_book(client, room):
    from .conftest import register_and_login

    headers = [register_and_login(client, email=f"u{i}@test.dev") for i in range(8)]

    def attempt(h):
        return book(client, h, room["id"], slot(16), slot(17)).status_code

    with ThreadPoolExecutor(max_workers=8) as pool:
        codes = list(pool.map(attempt, headers))
    assert codes.count(201) == 1
    assert codes.count(409) == 7
