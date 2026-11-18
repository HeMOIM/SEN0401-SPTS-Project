"""Build the demo world through the real pipeline: crawl -> process_version -> review -> publish -> anchor.

Nothing is inserted as a finished row. For every seed crawl of every app the demo website is set to the
step of that date, ``crawl_service`` fetches it (in-process, through CRAWL_HOST_OVERRIDE and a mock
transport, so robots.txt, normalisation, hashing and "unchanged" work as in production), the new
versions are dated to the crawl, the replay model extracts them, review decisions from the fixture are
applied by the demo operator, and published versions are anchored. The same code builds the world for
``scripts/seed_demo.py`` and for "Reset the demo": it writes a fresh database and graph next to the
live ones and swaps them in, so the running demo keeps answering until the new world is ready. On a
reset every anchor already on chain is found again (same docHash and clauseRoot -> anchored with its
original transaction), so a reset sends no transaction.
"""

from __future__ import annotations

import logging
import os
import threading
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Callable

import httpx
from sqlalchemy import create_engine, event, select
from sqlalchemy.orm import Session

from ..api.deps import hash_token
from ..chain.anchor import AnchorError, ChainClient, OnChainAnchor, anchor_version, run_anchoring
from ..config import Settings, get_settings
from ..crawler.capture import crawl_service
from ..crawler.fetch import Fetcher
from ..db import Base, session_scope
from ..graph.store import GraphStore, get_store
from ..models import Clause, Operator, PolicyVersion, VersionState
from ..pipeline.process import approve_clause, approve_publication, correct_clause, process_version
from ..registry import add_service
from . import document_for_url, load_fixture
from .replay import DemoReplayLLM
from .site import SITE_PREFIX, save_steps, seed_steps, site_response

log = logging.getLogger(__name__)

DEMO_OPERATOR = "Demo presenter"
DEMO_TOKEN = "ct_demo_operator_token"  # public on purpose: the demo sign-in shows it
SEED_ORIGIN = "http://demo-site.seed"  # never resolved: the seed's requests are answered in-process


class SeededOutage:
    """Chain stand-in for the recorded "anchoring failed three times" case: every call fails and no
    transaction is sent, so the real anchoring worker records three failed attempts."""

    def __init__(self, chain: ChainClient) -> None:
        self.address, self.chain_id = chain.address, chain.chain_id

    def anchor(self, service_id, version_no, doc_hash, clause_root, gas_multiplier):
        raise AnchorError("RPC provider did not answer (outage simulated by the demo seed; no transaction was sent)")

    def get_anchor(self, service_id, version_no) -> OnChainAnchor:
        raise AnchorError("simulated outage")

    def find_anchor_tx(self, service_id, version_no):
        return None


def make_chain(settings: Settings) -> ChainClient:
    """The chain the demo API anchors on (POLICY_ANCHOR_ADDRESS + ANCHOR_PRIVATE_KEY)."""
    from ..chain.anchor import Web3ChainClient

    return Web3ChainClient(settings)


def seed_fetcher(settings: Settings, fixture: dict, steps: dict[str, int]) -> Fetcher:
    """The real Fetcher, pointed at the demo website answered in-process from ``steps``."""

    def handler(request: httpx.Request) -> httpx.Response:
        rest = request.url.path[len(SITE_PREFIX) + 1 :] if request.url.path.startswith(SITE_PREFIX + "/") else ""
        host, _, path = rest.partition("/")
        status, body, media = site_response(fixture, steps, host, path)
        return httpx.Response(status, text=body, headers={"content-type": media})

    site = settings.model_copy(update={"crawl_host_override": SEED_ORIGIN + SITE_PREFIX, "crawl_min_delay_s": 0.0, "headless_fallback": False})
    client = httpx.Client(transport=httpx.MockTransport(handler), follow_redirects=True, headers={"User-Agent": settings.user_agent})
    return Fetcher(settings=site, client=client, sleep=lambda s: None, headless=None)


def _review(session: Session, version: PolicyVersion, decisions: list, operator: Operator, fixture_doc: dict, store: GraphStore) -> None:
    texts = {c["key"]: c["text"] for step in fixture_doc["steps"] for c in step["clauses"]}
    for decision in decisions:
        key, action = decision[0], decision[1]
        clause = session.scalar(select(Clause).where(Clause.version_id == version.id, Clause.text == texts[key]))
        if clause is None or clause.review_status != "pending":
            continue
        if action == "correct":
            correct_clause(session, clause, list(decision[2]), operator)
        else:
            approve_clause(session, clause, operator)
    approve_publication(session, version, operator, store)


def seed_world(
    session: Session,
    store: GraphStore,
    settings: Settings,
    chain: ChainClient,
    progress: Callable[[str], None] = lambda line: None,
) -> tuple[dict[str, int], list[dict]]:
    """Seed every fictional app into an empty database and graph. Returns the website steps and one
    line per captured version (app, document, version, status, transaction)."""
    fixture = load_fixture(settings)
    llm = DemoReplayLLM(fixture)
    steps = {key: 1 for key in seed_steps(fixture)}
    fetcher = seed_fetcher(settings, fixture, steps)
    operator = Operator(name=DEMO_OPERATOR, role="operator", token_hash=hash_token(DEMO_TOKEN))
    session.add(operator)
    session.flush()

    report = []
    for app in fixture["apps"]:
        service = add_service(session, app["slug"], settings=settings)
        for crawl in app["seed"]:
            for doc, step in crawl["steps"].items():
                steps[f"{app['slug']}/{doc}"] = step
            when = datetime.fromisoformat(crawl["date"]).replace(hour=3, tzinfo=timezone.utc)
            outcome = crawl_service(session, service, fetcher, trigger="scheduled")
            outcome.run.started_at, outcome.run.ended_at = when, when + timedelta(seconds=40)
            for v in outcome.new_versions:
                v.captured_at = when
            session.flush()
            for v in outcome.new_versions:
                doc = document_for_url(fixture, v.source_url)[1]
                process_version(session, v, llm, store, settings)
                if v.state == VersionState.IN_REVIEW:
                    _review(session, v, crawl.get("review", {}).get(doc["doc"], []), operator, doc, store)
                if v.state == VersionState.PUBLISHED:
                    outage = doc["doc"] in crawl.get("anchorOutage", [])
                    anchor_version(session, v, SeededOutage(chain) if outage else chain, store, settings)
                session.flush()
                line = {"app": app["slug"], "doc": doc["doc"], "versionNo": v.version_no, "status": v.status, "anchorTx": v.anchor_tx}
                report.append(line)
                progress(f"{app['name']} {doc['docName'].lower()} v{v.version_no}: {v.status}" + (f" ({v.anchor_tx})" if v.anchor_tx else ""))
            session.commit()
    return dict(steps), report


def _sqlite_path(url: str) -> Path:
    if not url.startswith("sqlite:///"):
        raise ValueError("the demo world lives in SQLite (DATABASE_URL=sqlite:///...)")
    return Path(url.removeprefix("sqlite:///"))


def build_world(settings: Settings | None = None, chain: ChainClient | None = None, progress: Callable[[str], None] = lambda line: None) -> list[dict]:
    """Seed into fresh files next to DATABASE_URL / GRAPH_PATH / DEMO_SITE_STATE and swap them in."""
    settings = settings or get_settings()
    chain = chain if chain is not None else make_chain(settings)
    db_path, graph_path = _sqlite_path(settings.database_url), Path(settings.graph_path)
    db_path.parent.mkdir(parents=True, exist_ok=True)
    graph_path.parent.mkdir(parents=True, exist_ok=True)
    new_db, new_graph = db_path.with_name(db_path.name + ".new"), graph_path.with_name(graph_path.name + ".new")
    for f in (new_db, new_graph):
        f.unlink(missing_ok=True)

    engine = create_engine(f"sqlite:///{new_db}", future=True, connect_args={"check_same_thread": False})

    @event.listens_for(engine, "connect")
    def _fk_on(dbapi_conn, _):  # same pragma as clausetrail.db
        dbapi_conn.execute("PRAGMA foreign_keys=ON")

    from .. import models  # noqa: F401  (register tables)

    Base.metadata.create_all(engine)
    try:
        with Session(engine, expire_on_commit=False) as session:
            steps, report = seed_world(session, GraphStore(new_graph), settings, chain, progress)
            session.commit()
    finally:
        engine.dispose()

    os.replace(new_db, db_path)
    os.replace(new_graph, graph_path)
    save_steps(Path(settings.demo_site_state), steps)
    new_graph.with_suffix(".lock").unlink(missing_ok=True)

    # a running demo API reopens the swapped files
    from .. import db

    live = db._engines.get(settings.database_url)
    if live is not None:
        live.dispose()
    return report


# ------------------------------------------------------------------ demo API helpers

_anchor_lock = threading.Lock()


def anchor_now() -> None:
    """Demo API: anchor what was just published at once (the live tracker's worker does it every 2 minutes)."""
    with _anchor_lock:
        settings = get_settings()
        try:
            chain = make_chain(settings)
        except AnchorError as exc:
            log.warning("demo anchoring is off: %s", exc)
            return
        with session_scope() as session:
            for v in run_anchoring(session, chain, get_store()):
                log.info("demo: %s v%s -> %s %s", v.service.slug, v.version_no, v.status, v.anchor_tx or v.anchor_error)
