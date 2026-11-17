from __future__ import annotations

import os
import sys
from pathlib import Path

import pytest

os.environ["CLAUSETRAIL_IGNORE_DOTENV"] = "1"  # keep the real .env (keys, Sepolia address) out of the tests

BACKEND = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND))
sys.path.insert(0, str(Path(__file__).resolve().parent))

FIXTURES = Path(__file__).resolve().parent / "fixtures"


@pytest.fixture
def env(tmp_path, monkeypatch):
    from clausetrail import db
    from clausetrail.config import get_settings
    from clausetrail.graph.store import reset_store_cache

    monkeypatch.setenv("DATABASE_URL", f"sqlite:///{tmp_path / 'test.db'}")
    monkeypatch.setenv("GRAPH_PATH", str(tmp_path / "graph.nq"))
    monkeypatch.setenv("AGREED_SERVICES_CSV", str(FIXTURES / "services_agreed.test.csv"))
    monkeypatch.setenv("LLM_API_KEY", "")
    monkeypatch.setenv("POLICY_ANCHOR_ADDRESS", "0x" + "ab" * 20)
    monkeypatch.setenv("ANCHOR_PRIVATE_KEY", "")
    get_settings.cache_clear()
    reset_store_cache()
    db._engines.clear()
    db.init_db()
    yield get_settings()
    get_settings.cache_clear()
    reset_store_cache()
    for engine in db._engines.values():
        engine.dispose()
    db._engines.clear()


@pytest.fixture
def session(env):
    from clausetrail.db import get_sessionmaker

    s = get_sessionmaker()()
    yield s
    s.rollback()
    s.close()


@pytest.fixture
def store(env):
    from clausetrail.graph.store import get_store

    return get_store()


@pytest.fixture
def llm():
    from fakes import FakeLLM

    return FakeLLM()


@pytest.fixture
def chain():
    from fakes import FakeChain

    return FakeChain()


def _reset_caches():
    from clausetrail import db
    from clausetrail.config import get_settings
    from clausetrail.graph.store import reset_store_cache

    get_settings.cache_clear()
    reset_store_cache()
    for engine in db._engines.values():
        engine.dispose()
    db._engines.clear()


@pytest.fixture(scope="session")
def chatterbox_template(tmp_path_factory):
    """Seed the ChatterBox demo service once; tests get a copy of the DB and graph."""
    import os

    from fakes import FakeChain, FakeLLM
    from seed import CHATTERBOX_DATES, chatterbox_texts, seed_service

    tmp = tmp_path_factory.mktemp("chatterbox")
    saved = {k: os.environ.get(k) for k in ("DATABASE_URL", "GRAPH_PATH", "AGREED_SERVICES_CSV", "POLICY_ANCHOR_ADDRESS")}
    os.environ.update({
        "DATABASE_URL": f"sqlite:///{tmp / 'test.db'}",
        "GRAPH_PATH": str(tmp / "graph.nq"),
        "AGREED_SERVICES_CSV": str(FIXTURES / "services_agreed.test.csv"),
        "POLICY_ANCHOR_ADDRESS": "0x" + "ab" * 20,
    })
    try:
        _reset_caches()
        from clausetrail import db
        from clausetrail.graph.store import get_store

        db.init_db()
        session = db.get_sessionmaker()()
        seed_service(session, get_store(), FakeLLM(), "chatterbox", chatterbox_texts(), CHATTERBOX_DATES, chain=FakeChain())
        session.commit()
        session.close()
    finally:
        for k, v in saved.items():
            if v is None:
                os.environ.pop(k, None)
            else:
                os.environ[k] = v
        _reset_caches()
    return tmp


@pytest.fixture
def chatterbox(env, chatterbox_template, tmp_path):
    import shutil

    from clausetrail.models import Service

    _reset_caches()
    shutil.copy(chatterbox_template / "test.db", tmp_path / "test.db")
    shutil.copy(chatterbox_template / "graph.nq", tmp_path / "graph.nq")
    return Service(id=101, slug="chatterbox")


@pytest.fixture
def chatterbox_service(chatterbox, session):
    from clausetrail.models import Service

    return session.get(Service, 101)
