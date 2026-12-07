"""FastAPI application entrypoint for HSO Trading (Auth, Markets, Physical Oil & Gas, News)."""
from __future__ import annotations

import asyncio
import contextlib
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from starlette.middleware.base import BaseHTTPMiddleware

from app.api.invoices_router import router as invoices_router
from app.api.market_router import router as market_router
from app.api.notification_router import router as notification_router
from app.api.preferences_router import router as preferences_router
from app.api.quote_router import router as quote_router
from app.api.support_crm_router import router as support_crm_router
from app.api.transactions_router import router as transactions_router
from app.auth.auth_router import desk_bridge_router
from app.auth.auth_router import router as auth_router
from app.config import settings
from app.db.database import init_db
from app.integrations.fueltrack.client import get_fueltrack_client

logging.basicConfig(level=getattr(logging, settings.LOG_LEVEL.upper(), logging.INFO))
logger = logging.getLogger(__name__)


class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    """Apply baseline zero-trust HTTP security headers on every response."""

    async def dispatch(self, request: Request, call_next) -> Response:
        response = await call_next(request)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        return response


async def _fueltrack_background_poller() -> None:
    """Periodically refresh shared FuelTrack snapshots to protect upstream API keys under heavy concurrency."""
    client = get_fueltrack_client()
    interval = max(15, int(settings.FUELTRACK_BG_REFRESH_SECONDS))
    while True:
        try:
            await asyncio.to_thread(client.warm_cache)
        except Exception as exc:
            logger.debug("FuelTrack background poller error: %s", exc)
        await asyncio.sleep(interval)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    poller_task: asyncio.Task[None] | None = None
    client = get_fueltrack_client()
    if settings.FUELTRACK_ENABLE_BG_POLLER and client.is_configured:
        poller_task = asyncio.create_task(_fueltrack_background_poller())
    try:
        yield
    finally:
        if poller_task is not None:
            poller_task.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await poller_task


def create_app() -> FastAPI:
    app = FastAPI(
        title=settings.APP_NAME,
        docs_url="/docs" if settings.DEBUG else None,
        redoc_url="/redoc" if settings.DEBUG else None,
        openapi_url="/openapi.json" if settings.DEBUG else None,
        lifespan=lifespan,
    )

    if settings.CORS_ORIGINS:
        app.add_middleware(
            CORSMiddleware,
            allow_origins=settings.CORS_ORIGINS,
            allow_credentials=True,
            allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
            allow_headers=["Content-Type", "Authorization", "Accept", "Origin", "X-CSRF-Token"],
        )

    app.add_middleware(SecurityHeadersMiddleware)

    @app.get("/healthz", tags=["system"])
    def healthz() -> dict:
        return {"status": "ok", "service": settings.APP_NAME, "email_sender": "info@hsotrading.com"}

    app.include_router(auth_router)
    app.include_router(auth_router, prefix="/api")
    app.include_router(desk_bridge_router)
    app.include_router(desk_bridge_router, prefix="/api")
    app.include_router(market_router)
    app.include_router(market_router, prefix="/api")
    app.include_router(quote_router)
    app.include_router(quote_router, prefix="/api")
    app.include_router(support_crm_router)
    app.include_router(support_crm_router, prefix="/api")
    app.include_router(notification_router)
    app.include_router(notification_router, prefix="/api")
    app.include_router(invoices_router)
    app.include_router(invoices_router, prefix="/api")
    app.include_router(transactions_router)
    app.include_router(transactions_router, prefix="/api")
    app.include_router(preferences_router)
    app.include_router(preferences_router, prefix="/api")
    return app


app = create_app()
