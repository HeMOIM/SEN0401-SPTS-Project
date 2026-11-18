"""FastAPI application factory. Run with: uvicorn clausetrail.api.app:app"""

from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .. import __version__
from ..config import get_settings
from ..db import init_db
from . import ids, operator, public


def create_app() -> FastAPI:
    settings = get_settings()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")

    @asynccontextmanager
    async def lifespan(_app: FastAPI):
        init_db()
        yield

    app = FastAPI(
        lifespan=lifespan,
        title="ClauseTrail API",
        version=__version__,
        description="Privacy-terms change tracker: versions, clause-level changes, grounded answers and on-chain anchors.",
    )
    origins = {settings.web_app_url.rstrip("/"), "http://localhost:5173", "http://127.0.0.1:5173"}
    app.add_middleware(
        CORSMiddleware,
        allow_origins=sorted(origins),
        allow_methods=["GET", "POST", "DELETE"],
        allow_headers=["Authorization", "Content-Type", "Accept"],
    )
    app.include_router(public.router)
    app.include_router(operator.router)
    app.include_router(ids.router)
    if settings.demo_mode:  # the demo API process only; elsewhere these paths are 404
        from ..demo.api import operator_router as demo_operator, site_router as demo_site

        app.include_router(demo_operator)
        app.include_router(demo_site)
    return app


app = create_app()
