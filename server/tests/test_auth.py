from .conftest import auth_headers


def test_register_login_and_me(client):
    r = client.post(
        "/api/auth/register",
        json={"email": "New.User@Test.dev", "password": "secret123", "full_name": "  Maria  "},
    )
    assert r.status_code == 201
    body = r.json()
    assert body["email"] == "new.user@test.dev"
    assert body["full_name"] == "Maria"
    assert body["role"] == "user"
    assert "password" not in body and "password_hash" not in body

    r = client.post("/api/auth/login", json={"email": "new.user@test.dev", "password": "secret123"})
    assert r.status_code == 200
    token = r.json()["access_token"]
    assert r.json()["expires_in"] > 0

    r = client.get("/api/auth/me", headers=auth_headers(token))
    assert r.status_code == 200
    assert r.json()["email"] == "new.user@test.dev"


def test_register_duplicate_email(client):
    payload = {"email": "dup@test.dev", "password": "secret123", "full_name": "Double"}
    assert client.post("/api/auth/register", json=payload).status_code == 201
    r = client.post("/api/auth/register", json=payload)
    assert r.status_code == 409


def test_register_validation_errors_are_readable(client):
    r = client.post("/api/auth/register", json={"email": "not-an-email", "password": "short", "full_name": ""})
    assert r.status_code == 422
    body = r.json()
    assert body["detail"]
    fields = {e["field"] for e in body["errors"]}
    assert {"email", "password", "full_name"} <= fields


def test_password_needs_letters_and_digits(client):
    r = client.post("/api/auth/register", json={"email": "a@test.dev", "password": "onlyletters", "full_name": "Anya"})
    assert r.status_code == 422
    assert "digit" in r.json()["errors"][0]["message"]


def test_wrong_password(client, user_headers):
    r = client.post("/api/auth/login", json={"email": "user@test.dev", "password": "wrong-pass1"})
    assert r.status_code == 401


def test_protected_endpoints_require_token(client):
    assert client.get("/api/auth/me").status_code == 401
    assert client.get("/api/rooms").status_code == 401
    assert client.get("/api/rooms", headers=auth_headers("garbage")).status_code == 401


def test_password_is_hashed(client, user_headers):
    from app.database import SessionLocal
    from app.models import User

    with SessionLocal() as db:
        user = db.query(User).filter_by(email="user@test.dev").one()
        assert user.password_hash != "password1"
        assert user.password_hash.startswith("$2")
