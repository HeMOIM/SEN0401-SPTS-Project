"""Shared API dependencies: DB session, graph store, LLM, operator authentication."""

from __future__ import annotations

import hashlib
import secrets
from typing import Iterator

from fastapi import Depends, Header, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..config import Settings, get_settings
from ..db import get_sessionmaker
from ..graph.store import GraphStore, get_store
from ..models import Operator, Service
from ..pipeline.llm import LLM, OpenAICompatibleLLM


def db_session() -> Iterator[Session]:
    session = get_sessionmaker()()
    try:
        yield session
        session.commit()
    except Exception:
        session.rollback()
        raise
    finally:
        session.close()


def graph_store() -> GraphStore:
    return get_store()


def settings_dep() -> Settings:
    return get_settings()


def llm_configured(settings: Settings) -> bool:
    if settings.llm_provider == "demo":
        return True
    return bool(settings.llm_api_key) or "localhost" in settings.llm_base_url or "127.0.0.1" in settings.llm_base_url


_llm_override: LLM | None = None


def set_llm_override(llm: LLM | None) -> None:
    """Tests (and the demo) can inject an LLM implementation."""
    global _llm_override
    _llm_override = llm


def llm_dep(settings: Settings = Depends(settings_dep)) -> LLM | None:
    if _llm_override is not None:
        return _llm_override
    if settings.llm_provider == "demo":  # demo with fictional apps: replays the fixture, no network
        from ..demo import load_fixture
        from ..demo.replay import DemoReplayLLM

        return DemoReplayLLM(load_fixture(settings))
    return OpenAICompatibleLLM(settings) if llm_configured(settings) else None


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def new_token() -> str:
    return "ct_" + secrets.token_urlsafe(32)


def require_operator(authorization: str = Header(default=""), session: Session = Depends(db_session)) -> Operator:
    scheme, _, token = authorization.partition(" ")
    if scheme.lower() != "bearer" or not token:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "operator token required", headers={"WWW-Authenticate": "Bearer"})
    op = session.scalar(select(Operator).where(Operator.token_hash == hash_token(token.strip())))
    if op is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "invalid operator token", headers={"WWW-Authenticate": "Bearer"})
    return op


def service_or_404(session: Session, slug: str, active_only: bool = False) -> Service:
    svc = session.scalar(select(Service).where(Service.slug == slug))
    if svc is None or (active_only and not svc.active):
        raise HTTPException(status.HTTP_404_NOT_FOUND, f"unknown service '{slug}'")
    return svc
