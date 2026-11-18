"""The demo with fictional apps: fixture, replay model, demo website + host override, demo endpoints,
idempotent re-anchoring and the seed (fake chain) reaching every case's state."""

from __future__ import annotations

import copy
import importlib.util
import json
import os
import shutil
from pathlib import Path

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from clausetrail.crawler.fetch import Fetcher, FetchError
from clausetrail.crawler.normalise import normalise_html, sha256_hex
from clausetrail.pipeline.llm import LLMError

BACKEND = Path(__file__).resolve().parent.parent
DEMO_DIR = BACKEND / "demo"
FIXTURE = json.loads((DEMO_DIR / "fixture.json").read_text(encoding="utf-8"))
TOKEN = {"Authorization": "Bearer ct_demo_operator_token"}


def _doc(slug: str, doc: str) -> tuple[dict, dict]:
    from clausetrail.demo import find_document

    return find_document(FIXTURE, slug, doc)


def _page_text(slug: str, doc: str, step: int) -> str:
    from clausetrail.demo.site import render_page

    app, d = _doc(slug, doc)
    return normalise_html(render_page(app, d, d["steps"][step - 1]))


# ------------------------------------------------------------------ fixture


def test_fixture_is_generated_from_the_content_source():
    spec = importlib.util.spec_from_file_location("demo_content", DEMO_DIR / "content.py")
    content = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(content)
    assert FIXTURE == json.loads(json.dumps(content.build())), "run: python demo/content.py"


def test_fixture_uses_leaf_concepts_and_realistic_versions():
    from clausetrail.graph.ontology import get_ontology

    onto = get_ontology()
    leaves = {c.id for c in onto.active() if not c.narrower}
    texts: dict[str, tuple] = {}
    for app in FIXTURE["apps"]:
        assert app["host"].endswith(".example")
        for doc in app["documents"]:
            for step in doc["steps"]:
                assert 25 <= len(step["clauses"]) <= 45, (app["slug"], doc["doc"], step["step"])
                for c in step["clauses"]:
                    assert set(c["concepts"]) <= leaves, c["key"]
                    assert texts.setdefault(c["text"], (c["concepts"], c["confidence"])) == (c["concepts"], c["confidence"])
            for failure in doc["failures"]:
                assert onto.get(failure["concepts"][0]) is None  # a scheme heading, which SHACL must reject
    # one deliberately uncertain clause in the prepared QuickBite version
    low = [c for c in _doc("quickbite", "privacy")[1]["steps"][2]["clauses"] if c["confidence"] < 0.75]
    assert [c["key"] for c in low] == ["qb-combine"]
    # the prepared FitTrack version is sure of every clause, so it publishes without review
    assert min(c["confidence"] for c in _doc("fittrack", "privacy")[1]["steps"][1]["clauses"]) >= 0.75


# ------------------------------------------------------------------ replay model


def test_replay_model_segments_verbatim_and_classifies_from_the_fixture():
    from clausetrail.demo.replay import DemoReplayLLM

    llm = DemoReplayLLM(FIXTURE)
    assert llm.model_name == llm.models_used() == "clausetrail-demo-replay"
    step = _doc("chatterbox", "privacy")[1]["steps"][4]
    text = _page_text("chatterbox", "privacy", 5)
    found = llm.complete_json("segment", "", text)["clauses"]
    assert found == [c["text"] for c in step["clauses"]]
    numbered = "\n".join(f"{i}. {t}" for i, t in enumerate(found[:3], start=1))
    results = llm.complete_json("classify", "", numbered)["results"]
    assert [(r["concepts"], r["confidence"]) for r in results] == [(c["concepts"], c["confidence"]) for c in step["clauses"][:3]]
    assert llm.complete_json("classify", "", "1. Some sentence that is not in any policy.")["results"][0]["concepts"] == []
    with pytest.raises(LLMError):
        llm.complete_json("answer", "", "{}")


def test_replay_model_injects_the_streamly_failures_by_attempt():
    from clausetrail.demo.replay import DemoReplayLLM

    llm = DemoReplayLLM(FIXTURE)
    household = next(f["text"] for f in _doc("streamly", "privacy")[1]["failures"] if f["key"] == "st-household")
    research = next(f["text"] for f in _doc("streamly", "privacy")[1]["failures"] if f["key"] == "st-research")
    first = llm.complete_json("classify", "", f"1. {household}\n2. {research}")["results"]
    retry = llm.complete_json("classify", "", f"1. {household}\n2. {research}", cache_tag="attempt2")["results"]
    assert [r["concepts"] for r in first] == [["DataCategories"], ["Recipients"]]
    assert retry[0]["concepts"] == ["IPAddress", "DeviceIdentifiers", "FraudPrevention"]
    assert retry[1]["concepts"] == ["Recipients"]


def test_replay_model_through_the_real_extraction():
    from clausetrail.demo.replay import DemoReplayLLM
    from clausetrail.pipeline.extract import extract

    text = _page_text("quickbite", "privacy", 3)
    result = extract(text, DemoReplayLLM(FIXTURE))
    expected = _doc("quickbite", "privacy")[1]["steps"][2]["clauses"]
    assert [c.text for c in result.clauses] == [c["text"] for c in expected]
    assert all(text[c.span_start : c.span_end] == c.text for c in result.clauses)
    assert not result.unlocated


# ------------------------------------------------------------------ demo website + host override


def _site_fetcher(settings, steps, seen=None):
    from clausetrail.demo.site import SITE_PREFIX, site_response

    def handler(request):
        if seen is not None:
            seen.append(str(request.url))
        host, _, path = request.url.path[len(SITE_PREFIX) + 1 :].partition("/")
        code, body, media = site_response(FIXTURE, steps, host, path)
        return httpx.Response(code, text=body, headers={"content-type": media})

    site = settings.model_copy(update={"crawl_host_override": "http://demo.test" + SITE_PREFIX})
    client = httpx.Client(transport=httpx.MockTransport(handler), follow_redirects=True)
    return Fetcher(settings=site, client=client, sleep=lambda s: None, headless=None)


def test_host_override_fetches_the_demo_site_for_the_policy_url(env):
    from clausetrail.demo.site import seed_steps

    seen: list[str] = []
    fetcher = _site_fetcher(env, seed_steps(FIXTURE), seen)
    result = fetcher.fetch("https://quickbite.example/privacy")
    assert result.url == result.final_url == "https://quickbite.example/privacy"
    assert seen == ["http://demo.test/api/demo-site/quickbite.example/robots.txt", "http://demo.test/api/demo-site/quickbite.example/privacy"]
    assert "QuickBite Privacy Notice" in normalise_html(result.html)
    assert "Fictional company" not in normalise_html(result.html)  # the label sits in the page chrome


def test_robots_txt_on_the_demo_site_blocks_the_fittrack_terms(env):
    from clausetrail.demo.site import seed_steps

    fetcher = _site_fetcher(env, seed_steps(FIXTURE))
    with pytest.raises(FetchError, match="robots.txt disallows https://fittrack.example/terms"):
        fetcher.fetch("https://fittrack.example/terms")
    assert fetcher.fetch("https://fittrack.example/privacy").status_code == 200


def test_footer_date_step_hashes_the_same_and_the_prepared_version_does_not():
    assert sha256_hex(_page_text("quickbite", "terms", 1)) == sha256_hex(_page_text("quickbite", "terms", 2))
    assert sha256_hex(_page_text("quickbite", "privacy", 2)) != sha256_hex(_page_text("quickbite", "privacy", 3))


def test_demo_endpoints_are_404_outside_demo_mode(env):
    from clausetrail.api.app import create_app

    assert not env.demo_mode
    with TestClient(create_app()) as client:
        assert client.get("/api/operator/demo/site", headers=TOKEN).status_code == 404
        assert client.post("/api/operator/demo/site/quickbite/privacy/next", headers=TOKEN).status_code == 404
        assert client.post("/api/operator/demo/reset", headers=TOKEN).status_code == 404
        assert client.get("/api/demo-site/quickbite.example/privacy").status_code == 404
        assert client.get("/api/demo-site/fittrack.example/robots.txt").status_code == 404


# ------------------------------------------------------------------ seed (fake chain)


def _demo_environ(tmp: Path) -> dict[str, str]:
    return {
        "DEMO_MODE": "true",
        "LLM_PROVIDER": "demo",
        "PIPELINE_PAUSED": "false",
        "DATABASE_URL": f"sqlite:///{tmp / 'clausetrail-demo.db'}",
        "GRAPH_PATH": str(tmp / "graph.nq"),
        "DEMO_SITE_STATE": str(tmp / "site.json"),
        "AGREED_SERVICES_CSV": str(DEMO_DIR / "services_agreed.demo.csv"),
        "PUBLIC_BASE_IRI": "https://w3id.org/clausetrail/demo/id/",
        "POLICY_ANCHOR_ADDRESS": "0x" + "ab" * 20,
        "CRAWL_MIN_DELAY_S": "0",
        "HEADLESS_FALLBACK": "false",
    }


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
def demo_world(tmp_path_factory):
    """The demo world seeded once with a fake chain; tests get copies of the files and the chain."""
    from fakes import FakeChain

    tmp = tmp_path_factory.mktemp("demo")
    env = _demo_environ(tmp)
    saved = {k: os.environ.get(k) for k in env}
    os.environ.update(env)
    try:
        _reset_caches()
        from clausetrail.config import get_settings
        from clausetrail.demo.world import build_world

        chain = FakeChain()
        report = build_world(get_settings(), chain)
    finally:
        for k, v in saved.items():
            if v is None:
                os.environ.pop(k, None)
            else:
                os.environ[k] = v
        _reset_caches()
    return tmp, chain, report


@pytest.fixture
def demo(demo_world, tmp_path, monkeypatch):
    """A copy of the seeded demo world, configured as the demo API process."""
    src, chain, report = demo_world
    for name in ("clausetrail-demo.db", "graph.nq", "site.json"):
        shutil.copy(src / name, tmp_path / name)
    for k, v in _demo_environ(tmp_path).items():
        monkeypatch.setenv(k, v)
    _reset_caches()
    chain = copy.deepcopy(chain)
    yield chain, report
    _reset_caches()


def _by_version(report):
    return {(r["app"], r["versionNo"]): r for r in report}


def test_seed_reaches_every_case(demo):
    from clausetrail.db import session_scope
    from clausetrail.models import Clause, CrawlRun, ExtractionRun, Operator, PolicyVersion, Service

    chain, report = demo
    states = {(r["app"], r["doc"], r["versionNo"]): r["status"] for r in report}
    # ChatterBox: long history, everything published and anchored
    assert [k for k in states if k[0] == "chatterbox"] == [
        ("chatterbox", "privacy", 1), ("chatterbox", "terms", 2), ("chatterbox", "privacy", 3), ("chatterbox", "privacy", 4),
        ("chatterbox", "privacy", 5), ("chatterbox", "terms", 6), ("chatterbox", "privacy", 7),
    ]
    assert all(s == "anchored" for k, s in states.items() if k[0] in ("chatterbox", "quickbite", "fittrack"))
    assert len([k for k in states if k[0] == "quickbite"]) == 3 and len([k for k in states if k[0] == "fittrack"]) == 1
    # Streamly: SHACL retry passes (v3), rejected after two failures (v4), anchor pending (v5)
    assert states[("streamly", "privacy", 3)] == "anchored"
    assert states[("streamly", "privacy", 4)] == "rejected"
    assert states[("streamly", "privacy", 5)] == "anchor_pending"
    assert states[("streamly", "terms", 2)] == "anchor_pending"  # left pending: the "Not anchored" example

    with session_scope() as s:
        def version(slug, no):
            return s.scalar(select(PolicyVersion).join(Service).where(Service.slug == slug, PolicyVersion.version_no == no))

        runs = lambda v: [r.outcome for r in s.scalars(select(ExtractionRun).where(ExtractionRun.version_id == v.id).order_by(ExtractionRun.id))]  # noqa: E731
        assert runs(version("streamly", 3)) == ["invalid", "valid"]
        v4 = version("streamly", 4)
        assert runs(v4) == ["invalid", "invalid"] and "SHACL" in v4.rejection_reason
        v5 = version("streamly", 5)
        assert v5.anchor_attempts == 3 and v5.anchor_error.count("no transaction was sent") == 3
        assert all(r.model_name == "clausetrail-demo-replay" for r in s.scalars(select(ExtractionRun)))
        # ChatterBox's uncertain location clause was corrected by the demo operator (twice: v5 and v7)
        reviewed = s.scalars(select(Clause).where(Clause.review_status == "corrected")).all()
        assert {c.version.version_no for c in reviewed} == {5, 7} and {c.version.service.slug for c in reviewed} == {"chatterbox"}
        assert s.scalar(select(Operator).where(Operator.name == "Demo presenter")) is not None
        # FitTrack: the terms page was skipped because of robots.txt
        fit = s.scalar(select(CrawlRun).join(Service, Service.id == CrawlRun.service_id).where(Service.slug == "fittrack"))
        assert fit.outcome == "partial" and "robots.txt disallows https://fittrack.example/terms" in fit.log
        # dates spread over 2026, as crawled
        assert version("chatterbox", 1).captured_at.month == 1 and version("chatterbox", 7).captured_at.month == 10
    assert len(chain.slots) == 13 and (203, 2) not in chain.slots


def test_seeded_changes_show_every_change_type(demo):
    from clausetrail.api.app import create_app

    with TestClient(create_app()) as client:
        cmp = client.get("/api/services/chatterbox/compare", params={"from": 1, "to": 7}).json()
        kinds = {(c["changeType"], concept["id"]) for c in cmp["changes"] for concept in c["concepts"]}
        assert {("modified", "FixedPeriod"), ("added", "ApproximateLocation"), ("added", "Affiliates"), ("added", "Age"), ("removed", "SaleOfData")} <= kinds
        first = client.get("/api/services/chatterbox/compare", params={"from": 1, "to": 3}).json()
        last = client.get("/api/services/chatterbox/compare", params={"from": 5, "to": 7}).json()
        assert [c["changeType"] for c in first["changes"] if any(k["id"] == "FixedPeriod" for k in c["concepts"])] == ["modified"]
        assert [c["changeType"] for c in last["changes"]] == ["modified"]
        assert len(client.get("/api/services/fittrack").json()["timeline"]) == 1
        answer = client.post("/api/ask", json={"service": "chatterbox", "question": "Do they share my location?"}).json()
        assert answer["supported"] and answer["generatedBy"] == "extractive" and answer["changes"]
        absent = client.post("/api/ask", json={"service": "chatterbox", "question": "Did anything change about my contacts?"}).json()
        assert absent["answer"] == "No supported change found" and not absent["supported"]


def test_reseeding_reuses_anchors_and_a_different_hash_fails_loudly(demo):
    from clausetrail.config import get_settings
    from clausetrail.demo.world import build_world

    chain, report = demo
    sent = chain.counter
    again = build_world(get_settings(), chain)
    assert chain.counter == sent  # no new transaction
    first, second = _by_version(report), _by_version(again)
    assert {k: r["anchorTx"] for k, r in first.items()} == {k: r["anchorTx"] for k, r in second.items()}

    # someone else's fingerprint in a slot: the version must not be marked anchored
    slot = (204, 1)
    chain.slots[slot] = type(chain.slots[slot])("11" * 32, "22" * 32, chain.slots[slot].block_time)
    third = _by_version(build_world(get_settings(), chain))
    assert third[("fittrack", 1)]["status"] == "anchor_pending" and third[("fittrack", 1)]["anchorTx"] is None
    assert chain.counter == sent


# ------------------------------------------------------------------ demo API: live flows and reset


@pytest.fixture
def demo_client(demo, monkeypatch):
    """The demo API with the fake chain, and the crawler answered in-process by the demo website."""
    from clausetrail.api import operator as operator_api
    from clausetrail.api.app import create_app
    from clausetrail.config import get_settings
    from clausetrail.demo import world
    from clausetrail.demo.site import DemoSite

    chain, _ = demo
    monkeypatch.setattr(world, "make_chain", lambda settings: chain)
    monkeypatch.setattr(operator_api, "Fetcher", lambda: world.seed_fetcher(get_settings(), FIXTURE, DemoSite().steps()))
    with TestClient(create_app()) as client:
        yield client, chain


def _version(client, slug, no):
    return next(v for v in client.get(f"/api/services/{slug}/versions").json() if v["versionNo"] == no)


def test_quickbite_live_flow_ends_in_review_then_publishes_and_anchors(demo_client):
    client, chain = demo_client
    site = client.get("/api/operator/demo/site", headers=TOKEN).json()
    page = next(p for p in site["pages"] if (p["slug"], p["doc"]) == ("quickbite", "privacy"))
    assert page["step"] == 2 and page["next"]["step"] == 3
    assert client.post("/api/operator/demo/site/quickbite/terms/next", headers=TOKEN).json()["step"] == 2
    assert client.post("/api/operator/demo/site/quickbite/privacy/next", headers=TOKEN).json()["step"] == 3
    assert client.post("/api/operator/demo/site/quickbite/privacy/next", headers=TOKEN).status_code == 409

    run = client.post("/api/operator/services/quickbite/crawl", headers=TOKEN).json()["run"]
    run = client.get(f"/api/operator/crawl-runs/{run['id']}", headers=TOKEN).json()
    assert any("quickbite.example/terms: unchanged" in line for line in run["lines"])  # footer date only
    assert [(v["versionNo"], v["status"]) for v in run["newVersions"]] == [(4, "in_review")]

    queue = client.get("/api/operator/queue", headers=TOKEN).json()
    low = queue["lowConfidence"]
    assert len(low) == 1 and low[0]["confidence"] < 0.75
    assert client.post(f"/api/operator/clauses/{low[0]['id']}/approve", headers=TOKEN).status_code == 200
    sent = chain.counter
    client.post(f"/api/operator/versions/{queue['inReview'][0]['id']}/publish", headers=TOKEN).raise_for_status()
    assert _version(client, "quickbite", 4)["status"] == "anchored" and chain.counter == sent + 1


def test_fittrack_robots_failure_then_snapshot_and_auto_published_version(demo_client):
    client, chain = demo_client
    run = client.post("/api/operator/services/fittrack/crawl", headers=TOKEN).json()["run"]
    run = client.get(f"/api/operator/crawl-runs/{run['id']}", headers=TOKEN).json()
    assert run["outcome"] == "partial" and any("robots.txt disallows" in line for line in run["lines"])

    sample = client.get("/api/operator/demo/site", headers=TOKEN).json()["snapshotSample"]
    download = client.get("/api" + sample["download"])
    assert "attachment" in download.headers["content-disposition"]
    created = client.post(
        "/api/operator/services/fittrack/snapshot",
        headers=TOKEN,
        data={"source_url": sample["sourceUrl"]},
        files={"file": (sample["fileName"], download.content, "text/html")},
    ).json()
    assert created == {"created": True, "versionNo": 2}
    assert _version(client, "fittrack", 2)["status"] == "anchored"

    client.post("/api/operator/demo/site/fittrack/privacy/next", headers=TOKEN).raise_for_status()
    client.post("/api/operator/services/fittrack/crawl", headers=TOKEN).raise_for_status()
    assert _version(client, "fittrack", 3)["status"] == "anchored"  # all clauses sure: no review
    cmp = client.get("/api/services/fittrack/compare", params={"from": 1, "to": 3}).json()
    assert {"Health", "BusinessPartners"} <= {k["id"] for c in cmp["changes"] if c["changeType"] == "added" for k in c["concepts"]}


def test_streamly_retry_anchor_anchors_and_reset_restores_the_seed_without_transactions(demo_client):
    client, chain = demo_client
    pending = client.get("/api/operator/queue", headers=TOKEN).json()["anchorPending"]
    assert sorted((v["service"], v["versionNo"]) for v in pending) == [("streamly", 2), ("streamly", 5)]
    v5 = next(v for v in pending if v["versionNo"] == 5)
    client.post(f"/api/operator/versions/{v5['id']}/retry-anchor", headers=TOKEN).raise_for_status()
    assert _version(client, "streamly", 5)["status"] == "anchored"
    client.post("/api/operator/demo/site/quickbite/privacy/next", headers=TOKEN).raise_for_status()

    sent = chain.counter
    assert client.post("/api/operator/demo/reset", headers=TOKEN).status_code == 202
    site = client.get("/api/operator/demo/site", headers=TOKEN).json()
    assert site["reset"]["running"] is False and site["reset"]["error"] == "" and site["reset"]["versions"] == 16
    assert next(p for p in site["pages"] if (p["slug"], p["doc"]) == ("quickbite", "privacy"))["step"] == 2
    assert _version(client, "streamly", 5)["status"] == "anchor_pending"
    assert chain.counter == sent
    # Retry after a reset finds the anchor it wrote before: anchored again, still no new transaction
    pending = client.get("/api/operator/queue", headers=TOKEN).json()["anchorPending"]
    v5 = next(v for v in pending if v["versionNo"] == 5)
    client.post(f"/api/operator/versions/{v5['id']}/retry-anchor", headers=TOKEN).raise_for_status()
    assert _version(client, "streamly", 5)["status"] == "anchored" and chain.counter == sent
