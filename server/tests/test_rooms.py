from .conftest import slot


def make_room(client, headers, **overrides):
    data = {"name": "R-1", "building": "Building R", "floor": 1, "capacity": 10, "equipment": []}
    data.update(overrides)
    r = client.post("/api/rooms", json=data, headers=headers)
    assert r.status_code == 201, r.text
    return r.json()


def test_list_rooms_with_filters(client, admin_headers, user_headers):
    make_room(client, admin_headers, name="Big", capacity=100, equipment=["projector", "sound_system"])
    make_room(client, admin_headers, name="Small", capacity=6, equipment=["whiteboard"], description="Переговорная комната")  # кириллица тоже должна искаться
    make_room(client, admin_headers, name="Lab", capacity=25, equipment=["computers", "projector"])

    names = lambda r: [x["name"] for x in r.json()]  # noqa: E731
    assert len(client.get("/api/rooms", headers=user_headers).json()) == 3
    assert set(names(client.get("/api/rooms?min_capacity=20", headers=user_headers))) == {"Big", "Lab"}
    assert set(names(client.get("/api/rooms?equipment=projector", headers=user_headers))) == {"Big", "Lab"}
    assert names(client.get("/api/rooms?equipment=projector&equipment=computers", headers=user_headers)) == ["Lab"]
    assert names(client.get("/api/rooms?q=переговор", headers=user_headers)) == ["Small"]


def test_get_room_and_404(client, user_headers, room):
    assert client.get(f"/api/rooms/{room['id']}", headers=user_headers).json()["name"] == "A-205"
    assert client.get("/api/rooms/9999", headers=user_headers).status_code == 404


def test_only_admin_manages_rooms(client, user_headers, room):
    r = client.post("/api/rooms", json={"name": "X", "building": "B", "floor": 1, "capacity": 5}, headers=user_headers)
    assert r.status_code == 403
    assert client.patch(f"/api/rooms/{room['id']}", json={"capacity": 1}, headers=user_headers).status_code == 403
    assert client.delete(f"/api/rooms/{room['id']}", headers=user_headers).status_code == 403


def test_room_name_unique(client, admin_headers, room):
    r = client.post("/api/rooms", json={"name": "a-205", "building": "B", "floor": 1, "capacity": 5}, headers=admin_headers)
    assert r.status_code == 409


def test_update_room(client, admin_headers, room):
    r = client.patch(f"/api/rooms/{room['id']}", json={"capacity": 35, "equipment": ["computers"]}, headers=admin_headers)
    assert r.status_code == 200
    assert r.json()["capacity"] == 35
    assert r.json()["equipment"] == ["computers"]
    assert r.json()["name"] == "A-205"

    r = client.patch(f"/api/rooms/{room['id']}", json={"name": None}, headers=admin_headers)
    assert r.status_code == 422


def test_room_validation(client, admin_headers):
    r = client.post(
        "/api/rooms",
        json={"name": "", "building": "B", "floor": 1, "capacity": 0, "equipment": ["teleport"]},
        headers=admin_headers,
    )
    assert r.status_code == 422
    fields = {e["field"] for e in r.json()["errors"]}
    assert {"name", "capacity"} <= fields
    assert any(f.startswith("equipment") for f in fields)


def test_deactivate_room(client, admin_headers, user_headers, room):
    r = client.post(
        "/api/bookings",
        json={"room_id": room["id"], "title": "Seminar", "start_time": slot(10), "end_time": slot(11)},
        headers=user_headers,
    )
    booking_id = r.json()["id"]

    # нельзя отключить пока есть будущие брони
    assert client.delete(f"/api/rooms/{room['id']}", headers=admin_headers).status_code == 409

    client.post(f"/api/bookings/{booking_id}/cancel", headers=admin_headers)
    assert client.delete(f"/api/rooms/{room['id']}", headers=admin_headers).status_code == 204

    assert client.get("/api/rooms", headers=user_headers).json() == []
    assert client.get(f"/api/rooms/{room['id']}", headers=user_headers).status_code == 404
    assert len(client.get("/api/rooms?include_inactive=true", headers=admin_headers).json()) == 1

    # disabled room cant be booked
    r = client.post(
        "/api/bookings",
        json={"room_id": room["id"], "title": "Seminar", "start_time": slot(12), "end_time": slot(13)},
        headers=user_headers,
    )
    assert r.status_code == 404


def test_meta(client):
    r = client.get("/api/meta")
    assert r.status_code == 200
    body = r.json()
    assert body["timezone"] == "Europe/Moscow"
    assert {e["value"] for e in body["equipment"]} >= {"projector", "whiteboard"}
