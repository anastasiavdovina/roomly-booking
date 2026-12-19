import logging
import time
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .config import settings
from .database import Base, SessionLocal, engine
from .routers import auth, bookings, rooms
from .schemas import EQUIPMENT_LABELS, EquipmentOption, MetaOut
from .seed import seed
from .timeutils import today_local

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
access_log = logging.getLogger("roomly.access")


def init_db() -> None:
    Base.metadata.create_all(engine)
    with SessionLocal() as db:
        seed(db)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    yield


app = FastAPI(
    title="Roomly API",
    description="API for booking classrooms and meeting rooms. "
    "To call protected methods get a token in `POST /api/auth/login` and press **Authorize**",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# логируем каждый запрос + сколько он занял
@app.middleware("http")
async def log_requests(request: Request, call_next):
    started = time.perf_counter()
    response = await call_next(request)
    elapsed_ms = (time.perf_counter() - started) * 1000
    response.headers["X-Process-Time-Ms"] = f"{elapsed_ms:.1f}"
    access_log.info("%s %s -> %d (%.1f ms)", request.method, request.url.path, response.status_code, elapsed_ms)
    return response


# ошибки валидации в одном формате: detail + список полей
@app.exception_handler(RequestValidationError)
async def validation_error_handler(_request: Request, exc: RequestValidationError):
    errors = []
    for err in exc.errors():
        field = ".".join(str(p) for p in err["loc"] if p not in ("body", "query", "path"))
        # у pydantic и email-validator иногда точка в конце, убираем
        message = err["msg"].removeprefix("Value error, ").rstrip(".")
        errors.append({"field": field or None, "message": message})
    return JSONResponse(status_code=422, content={"detail": "Some fields are invalid", "errors": errors})


app.include_router(auth.router)
app.include_router(rooms.router)
app.include_router(bookings.router)
app.include_router(bookings.admin_router)


@app.get("/api/health", tags=["Service"], summary="Health check")
def health():
    return {"status": "ok"}


# правила бронирования для клиента, чтобы не хардкодить их там
@app.get("/api/meta", response_model=MetaOut, tags=["Service"], summary="Booking rules and equipment list")
def meta():
    return MetaOut(
        timezone=settings.app_timezone,
        today=today_local(),
        work_day_start_hour=settings.work_day_start_hour,
        work_day_end_hour=settings.work_day_end_hour,
        min_booking_minutes=settings.min_booking_minutes,
        max_booking_minutes=settings.max_booking_minutes,
        booking_step_minutes=settings.booking_step_minutes,
        max_days_ahead=settings.max_days_ahead,
        equipment=[EquipmentOption(value=k, label=v) for k, v in EQUIPMENT_LABELS.items()],
    )
