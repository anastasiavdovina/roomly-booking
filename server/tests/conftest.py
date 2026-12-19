import os
import tempfile

# env надо выставить до импорта app
# файловая sqlite а не in-memory, чтобы у параллельных запросов были свои соединения
_tmpdir = tempfile.mkdtemp(prefix="roomly-tests-")
os.environ["DATABASE_URL"] = f"sqlite:///{_tmpdir}/test.db"
os.environ["SEED_DEMO_DATA"] = "false"
os.environ["BCRYPT_ROUNDS"] = "4"  # so tests are fast
os.environ["ADMIN_EMAIL"] = "admin@test.dev"
os.environ["ADMIN_PASSWORD"] = "admin12345"

from datetime import datetime, time, timedelta  # noqa: E402

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.config import settings  # noqa: E402
from app.database import Base, engine  # noqa: E402
from app.main import app  # noqa: E402
from app.timeutils import today_local  # noqa: E402


@pytest.fixture(autouse=True)
def client():
    Base.metadata.drop_all(engine)
    with TestClient(app) as c:  # lifespan создает таблицы и админа
        yield c


def auth_headers(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def register_and_login(client, email="user@test.dev", password="password1", full_name="Ivan Ivanov") -> dict:
    r = client.post("/api/auth/register", json={"email": email, "password": password, "full_name": full_name})
    assert r.status_code == 201, r.text
    r = client.post("/api/auth/login", json={"email": email, "password": password})
    assert r.status_code == 200, r.text
    return auth_headers(r.json()["access_token"])


@pytest.fixture
def user_headers(client):
    return register_and_login(client)


@pytest.fixture
def other_headers(client):
    return register_and_login(client, email="other@test.dev", full_name="Petr Petrov")


@pytest.fixture
def admin_headers(client):
    r = client.post("/api/auth/login", json={"email": "admin@test.dev", "password": "admin12345"})
    assert r.status_code == 200, r.text
    return auth_headers(r.json()["access_token"])


@pytest.fixture
def room(client, admin_headers) -> dict:
    r = client.post(
        "/api/rooms",
        json={"name": "A-205", "building": "Building A", "floor": 2, "capacity": 30, "equipment": ["projector", "whiteboard"]},
        headers=admin_headers,
    )
    assert r.status_code == 201, r.text
    return r.json()


# iso время в таймзоне сервиса через days дней
def slot(hour: int, minute: int = 0, days: int = 1) -> str:
    day = today_local() + timedelta(days=days)
    return datetime.combine(day, time(hour, minute), tzinfo=settings.tz).isoformat()
