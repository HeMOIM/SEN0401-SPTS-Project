"""Smoke test of the full path on PostgreSQL (CI sets TEST_DATABASE_URL to a postgres service)."""

from __future__ import annotations

import os

import pytest

PG = os.environ.get("TEST_DATABASE_URL")
pytestmark = pytest.mark.skipif(not PG, reason="TEST_DATABASE_URL (PostgreSQL) not set")


@pytest.fixture
def pg_env(tmp_path, monkeypatch):
    from clausetrail import db
    from clausetrail.config import get_settings
    from clausetrail.graph.store import reset_store_cache

    from conftest import FIXTURES, _reset_caches

    monkeypatch.setenv("DATABASE_URL", PG)
    monkeypatch.setenv("GRAPH_PATH", str(tmp_path / "graph.nq"))
    monkeypatch.setenv("AGREED_SERVICES_CSV", str(FIXTURES / "services_agreed.test.csv"))
    _reset_caches()
    from clausetrail import models  # noqa: F401

    db.Base.metadata.drop_all(db.get_engine())
    db.init_db()
    yield get_settings()
    db.Base.metadata.drop_all(db.get_engine())
    _reset_caches()
    reset_store_cache()


def test_postgres_capture_pipeline_publish_anchor_and_ask(pg_env):
    from clausetrail.db import get_sessionmaker
    from clausetrail.graph.store import get_store
    from clausetrail.qa.answer import answer_question

    from fakes import FakeChain, FakeLLM
    from seed import quickbite_texts, seed_service

    session = get_sessionmaker()()
    try:
        svc = seed_service(session, get_store(), FakeLLM(), "quickbite", quickbite_texts(), chain=FakeChain())
        session.commit()
        assert [v.status for v in svc.versions] == ["anchored", "anchored"]
        res = answer_question(session, get_store(), svc, "What changed about my location?", FakeLLM())
        assert res.supported and res.changes
        session.commit()
    finally:
        session.close()
