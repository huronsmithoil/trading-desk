"""FastAPI application entrypoint for HSO Trading (Phase 1A Auth & Health)."""
from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from starlette.middleware.base import BaseHTTPMiddleware

from app.auth.auth_router import router as auth_router
from app.config import settings
from app.db.database import init_db

logging.basicConfig(level=getattr(logging, settings.LOG_LEVEL.upper(), logging.INFO))


class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    """Apply baseline zero-trust HTTP security headers on every response."""

    async def dispatch(self, request: Request, call_next) -> Response:
        response = await call_next(request)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        return response


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    yield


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
    return app


app = create_app()
