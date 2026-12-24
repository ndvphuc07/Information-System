import json
import os
import secrets
import time
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from statistics import NormalDist
from typing import Annotated, Literal

from fastapi import Depends, FastAPI, HTTPException, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

from catalog import catalog_router
from administration import admin_router
from workspace import workspace_router
from inventory import inventory_router
from replenishment import replenishment_router
from forecast import forecast_router
from signals import signals_router
from import_demo import import_demo, seed_default_accounts
from storage import DATABASE, check_password, database, initialize, token_hash

Role = Literal["STORE_OWNER", "DEMAND_PLANNER", "INVENTORY_AND_WAREHOUSE_MANAGER", "STORE_STAFF"]
SERVICE_LEVEL = Field(gt=50, le=99.99)
ServiceLevel = Annotated[float, SERVICE_LEVEL]
Nonnegative = Annotated[float, Field(ge=0)]
IdleTimeout = Annotated[int, Field(ge=1, le=2_147_483_647)]
bearer = HTTPBearer(auto_error=False)
dummy_hash = f"{secrets.token_hex(16)}:{'0' * 128}"
MAX_SESSION_AGE = 8 * 60 * 60
LOGIN_WINDOW = 60
LOGIN_LIMIT = 12


class StrictInput(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, allow_inf_nan=False)


class Login(StrictInput):
    identifier: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=254)]
    password: Annotated[str, StringConstraints(min_length=1, max_length=1024)]


class Account(BaseModel):
    userId: int
    username: str
    email: str
    role: Role


class LoginResult(BaseModel):
    accessToken: str
    tokenType: Literal["Bearer"] = "Bearer"
    user: Account


class ZScoreRequest(StrictInput):
    targetServiceLevel: ServiceLevel


class ZScoreResult(BaseModel):
    targetServiceLevel: float
    zScore: float


class SettingsPatch(StrictInput):
    targetServiceLevel: ServiceLevel | None = None
    trendSpikeThreshold: Nonnegative | None = None
    overstockThresholdPct: Nonnegative | None = None
    forecastErrorThreshold: Nonnegative | None = None
    forecastBiasThreshold: Nonnegative | None = None
    sessionIdleTimeoutMin: IdleTimeout | None = None

    @model_validator(mode="after")
    def require_values_for_mandatory_fields(self):
        for field in ("targetServiceLevel", "sessionIdleTimeoutMin"):
            if field in self.model_fields_set and getattr(self, field) is None:
                raise ValueError(f"{field} requires a value")
        if not self.model_fields_set:
            raise ValueError("Send at least one setting to update")
        return self


class PlanningSettings(ZScoreResult):
    settingId: int
    trendSpikeThreshold: float | None
    overstockThresholdPct: float | None
    forecastErrorThreshold: float | None
    forecastBiasThreshold: float | None
    sessionIdleTimeoutMin: int
    updatedBy: int | None
    updatedAt: str | None


def error(status, code, message, headers=None):
    return HTTPException(status, detail={"code": code, "message": message}, headers=headers)


def unauthorized():
    return error(401, "AUTH_REQUIRED", "Vui lòng đăng nhập.", {"WWW-Authenticate": "Bearer"})


def account(row):
    return Account(userId=row["userId"], username=row["username"], email=row["email"], role=row["roleName"])


def z_score(service_level):
    return NormalDist().inv_cdf(service_level / 100)


def create_app(db_path=DATABASE):
    @asynccontextmanager
    async def lifespan(_app):
        initialize(db_path)
        if os.getenv("RETAIL_AUTO_SEED", "true").strip().lower() not in {"0", "false", "no"}:
            seed_default_accounts(db_path)
            import_demo(db_path)
        yield

    app = FastAPI(title="Retail Inventory Planning API", lifespan=lifespan)

    @app.get("/health")
    def health():
        return {"status": "ok"}

    @app.exception_handler(RequestValidationError)
    async def validation_error(_request: Request, exc: RequestValidationError):
        details = [
            {"loc": issue["loc"], "type": issue["type"], "msg": issue["msg"]}
            for issue in exc.errors()
        ]
        return JSONResponse(status_code=422, content={"detail": details})

    origins = [origin.strip() for origin in os.getenv("RETAIL_CORS_ORIGINS", "").split(",") if origin.strip()]
    if origins:
        app.add_middleware(
            CORSMiddleware,
            allow_origins=origins,
            allow_methods=["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
            allow_headers=["Authorization", "Content-Type"],
        )

    def active_session(credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)]):
        if not credentials or len(credentials.credentials) > 128:
            raise unauthorized()

        now = int(time.time())
        digest = token_hash(credentials.credentials)
        with database(db_path) as connection:
            # Check authorization and refresh idle time in one database statement.
            refreshed = connection.execute(
                """UPDATE USER_SESSION SET lastSeenAt = MAX(lastSeenAt, ?)
                   WHERE tokenHash = ? AND createdAt > ?
                   AND lastSeenAt > ? - (SELECT sessionIdleTimeoutMin * 60 FROM PLANNING_SETTING)
                   AND userId IN (SELECT userId FROM USER_ACCOUNT WHERE isActive = 1)
                   RETURNING userId""",
                (now, digest, now - MAX_SESSION_AGE, now),
            ).fetchone()
            if refreshed is None:
                raise unauthorized()
            row = connection.execute(
                "SELECT * FROM USER_ACCOUNT WHERE userId = ?", (refreshed["userId"],)
            ).fetchone()
        return account(row), digest

    def current_user(session=Depends(active_session)):
        return session[0]

    def planning_reader(user: Annotated[Account, Depends(current_user)]):
        if user.role not in ("STORE_OWNER", "DEMAND_PLANNER"):
            raise error(403, "FORBIDDEN", "Bạn không có quyền xem cấu hình kế hoạch.")
        return user

    def planning_writer(user: Annotated[Account, Depends(planning_reader)]):
        if user.role != "STORE_OWNER":
            raise error(403, "FORBIDDEN", "Bạn không có quyền sửa cấu hình kế hoạch.")
        return user

    @app.post("/auth/login", response_model=LoginResult)
    def login(payload: Login, request: Request, response: Response):
        now = int(time.time())
        ip = request.client.host if request.client else "unknown"
        window = now - now % LOGIN_WINDOW
        with database(db_path) as connection:
            connection.execute("DELETE FROM LOGIN_ATTEMPT WHERE windowStart < ?", (window,))
            limit_result = connection.execute(
                """INSERT INTO LOGIN_ATTEMPT VALUES (?, ?, 1)
                   ON CONFLICT(ipAddress) DO UPDATE SET attempts = attempts + 1
                   WHERE attempts < ? RETURNING attempts""",
                (ip, window, LOGIN_LIMIT),
            ).fetchone()
            if limit_result is None:
                raise error(429, "TOO_MANY_ATTEMPTS", "Thử lại sau.", {"Retry-After": str(window + LOGIN_WINDOW - now)})
            identifier = payload.identifier.casefold()
            # Usernames exclude @, making email and username namespaces unambiguous.
            sql = (
                "SELECT * FROM USER_ACCOUNT WHERE email = ?" if "@" in identifier
                else "SELECT * FROM USER_ACCOUNT WHERE username = ?"
            )
            row = connection.execute(sql, (identifier,)).fetchone()

        if not check_password(payload.password, row["passwordHash"] if row else dummy_hash) or row is None:
            raise error(401, "INVALID_CREDENTIALS", "Tên đăng nhập, email hoặc mật khẩu không đúng.")

        token = secrets.token_urlsafe(32)
        now = int(time.time())
        with database(db_path) as connection:
            connection.execute("BEGIN IMMEDIATE")
            current = connection.execute("SELECT * FROM USER_ACCOUNT WHERE userId = ?", (row["userId"],)).fetchone()
            if current is None or current["passwordHash"] != row["passwordHash"]:
                raise error(401, "INVALID_CREDENTIALS", "Tên đăng nhập, email hoặc mật khẩu không đúng.")
            if not current["isActive"]:
                raise error(403, "ACCOUNT_DISABLED", "Tài khoản đã bị vô hiệu hóa.")
            connection.execute("DELETE FROM USER_SESSION WHERE createdAt <= ?", (now - MAX_SESSION_AGE,))
            connection.execute(
                "INSERT INTO USER_SESSION VALUES (?, ?, ?, ?)",
                (token_hash(token), current["userId"], now, now),
            )
        response.headers["Cache-Control"] = "no-store"
        return LoginResult(accessToken=token, user=account(current))

    @app.get("/auth/me", response_model=Account)
    def me(user: Annotated[Account, Depends(current_user)]):
        return user

    @app.post("/auth/logout", status_code=204)
    def logout(session=Depends(active_session)):
        with database(db_path) as connection:
            connection.execute("DELETE FROM USER_SESSION WHERE tokenHash = ?", (session[1],))
        return Response(status_code=204)

    @app.get("/settings/planning", response_model=PlanningSettings, dependencies=[Depends(planning_reader)])
    def read_settings():
        with database(db_path) as connection:
            return dict(connection.execute("SELECT * FROM PLANNING_SETTING WHERE settingId = 1").fetchone())

    @app.post("/settings/planning/z-score", response_model=ZScoreResult, dependencies=[Depends(planning_writer)])
    def suggest_z_score(payload: ZScoreRequest):
        return ZScoreResult(targetServiceLevel=payload.targetServiceLevel, zScore=z_score(payload.targetServiceLevel))

    @app.patch("/settings/planning", response_model=PlanningSettings)
    def update_settings(payload: SettingsPatch, user: Annotated[Account, Depends(planning_writer)]):
        proposed = payload.model_dump(exclude_unset=True)
        if "targetServiceLevel" in proposed:
            proposed["zScore"] = z_score(proposed["targetServiceLevel"])

        with database(db_path) as connection:
            connection.execute("BEGIN IMMEDIATE")
            previous = dict(connection.execute("SELECT * FROM PLANNING_SETTING WHERE settingId = 1").fetchone())
            changes = {field: value for field, value in proposed.items() if previous[field] != value}
            if not changes:
                return previous

            stamp = datetime.now(timezone.utc).isoformat(timespec="microseconds")
            assignments = ", ".join(f"{field} = ?" for field in changes)
            connection.execute(
                f"UPDATE PLANNING_SETTING SET {assignments}, updatedBy = ?, updatedAt = ? WHERE settingId = 1",
                (*changes.values(), user.userId, stamp),
            )
            connection.executemany(
                """INSERT INTO AUDIT_CHANGE_LOG
                   (changedBy, entityName, recordId, fieldName, oldValue, newValue, changedAt)
                   VALUES (?, 'PLANNING_SETTING', 1, ?, ?, ?, ?)""",
                [
                    (user.userId, field, json.dumps(previous[field]), json.dumps(value), stamp)
                    for field, value in changes.items()
                ],
            )
            return dict(connection.execute("SELECT * FROM PLANNING_SETTING WHERE settingId = 1").fetchone())

    app.include_router(catalog_router(db_path, current_user, error))
    app.include_router(inventory_router(db_path, current_user, error))
    app.include_router(forecast_router(db_path, current_user, error))
    app.include_router(signals_router(db_path, current_user, error))
    app.include_router(replenishment_router(db_path, current_user, error))
    app.include_router(workspace_router(db_path, current_user, error))
    app.include_router(admin_router(db_path, current_user, error))
    return app


app = create_app()
