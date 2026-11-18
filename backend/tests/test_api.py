"""HTTP API (FastAPI TestClient) for the public pages, the operator page and IRI dereferencing."""

from __future__ import annotations

import time

import pytest
from fastapi.testclient import TestClient
from rdflib import Graph
from rdflib.namespace import RDF

from clausetrail.graph.namespaces import CT

from fakes import FakeLLM


@pytest.fixture
def client(chatterbox):
    from clausetrail.api.app import create_app
    from clausetrail.api.deps import set_llm_override

    set_llm_override(FakeLLM())
    with TestClient(create_app()) as c:
        yield c
    set_llm_override(None)


@pytest.fixture
def operator_token(client):
    from clausetrail.api.deps import hash_token, new_token
    from clausetrail.db import session_scope
    from clausetrail.models import Operator

    token = new_token()
    with session_scope() as s:
        s.add(Operator(name="Club operator", role="operator", token_hash=hash_token(token)))
    return token


def auth(token):
    return {"Authorization": f"Bearer {token}"}


def test_search_and_recent(client):
    hits = client.get("/api/services", params={"q": "chat"}).json()
    assert [h["slug"] for h in hits] == ["chatterbox"]
    assert hits[0]["latestVersion"]["versionNo"] == 7
    recent = client.get("/api/services/recent").json()
    assert recent[0]["slug"] == "chatterbox" and recent[0]["version"]["versionNo"] == 7


def test_service_timeline_is_ordered_and_tagged(client):
    page = client.get("/api/services/chatterbox").json()
    timeline = page["timeline"]
    assert [t["versionNo"] for t in timeline] == [4, 5, 6, 7]
    assert [t["capturedAt"] for t in timeline] == sorted(t["capturedAt"] for t in timeline)
    v7 = timeline[-1]
    assert {"Location", "Third-party sharing"} <= {c["label"] for c in v7["changedCategories"]}
    assert v7["anchorUrl"].startswith("https://sepolia.etherscan.io/tx/")


def test_version_history_api_lists_every_captured_version_with_hash(client):
    rows = client.get("/api/services/chatterbox/versions").json()
    assert [r["versionNo"] for r in rows] == [4, 5, 6, 7]
    assert all(len(r["docHash"]) == 64 and r["capturedAt"] for r in rows)


def test_ask_nominal_under_five_seconds(client):
    t = time.perf_counter()
    r = client.post("/api/ask", json={"service": "chatterbox", "question": "What changed about my location data?", "since": "2026-09-01"})
    elapsed = time.perf_counter() - t
    body = r.json()
    assert r.status_code == 200 and elapsed < 5
    assert body["supported"] and "v7-c41" in body["answer"]
    assert body["changes"][0]["newClause"]["id"] == "v7-c41"
    assert any(v["versionNo"] == 7 and v["anchorUrl"] for v in body["versions"])
    assert "not legal advice" in body["disclaimer"]


def test_ask_absent(client):
    body = client.post("/api/ask", json={"service": "chatterbox", "question": "Did they start reading my contacts?"}).json()
    assert body["answer"] == "No supported change found" and body["supported"] is False


def test_compare_and_turtle_export(client):
    cmp = client.get("/api/services/chatterbox/compare", params={"from": 6, "to": 7}).json()
    labels = {c["label"] for c in cmp["categories"]}
    assert {"Location", "Third-party sharing", "Contact details"} <= labels
    r = client.get("/api/services/chatterbox/compare.ttl", params={"from": 6, "to": 7})
    assert r.headers["content-type"].startswith("text/turtle")
    assert "attachment" in r.headers["content-disposition"]
    g = Graph().parse(data=r.text, format="turtle")
    records = list(g.subjects(RDF.type, CT.ChangeRecord))
    assert len(records) == cmp["changeRecords"] and len(records) > 0


def test_verify_data_and_text_hash(client):
    info = client.get("/api/verify/chatterbox/7").json()
    text = client.get("/api/services/chatterbox/versions/7/text").text
    import hashlib

    assert hashlib.sha256(text.encode()).hexdigest() == info["docHash"]
    assert info["serviceId"] == 101 and info["anchorTx"]
    norm = client.post("/api/normalise", data={"text": text}).json()
    assert norm["docHash"] == info["docHash"]
    edited = client.post("/api/normalise", data={"text": text.replace("approximate", "approximata")}).json()
    assert edited["docHash"] != info["docHash"]


def test_clause_merkle_proof(client):
    from clausetrail.chain.merkle import verify_proof

    p = client.get("/api/services/chatterbox/versions/7/clauses/41/proof").json()
    assert p["clauseRoot"] == p["anchoredRoot"]
    assert verify_proof(p["clauseHash"], p["proof"], p["anchoredRoot"])


def test_iri_content_negotiation(client):
    path = "/id/service/chatterbox/version/7/clause/41"
    ttl = client.get(path, headers={"Accept": "text/turtle"})
    assert ttl.headers["content-type"].startswith("text/turtle") and "v7-c41" in ttl.text
    jsonld = client.get(path, headers={"Accept": "application/ld+json"})
    assert jsonld.headers["content-type"].startswith("application/ld+json") and jsonld.json()
    html = client.get("/id/service/chatterbox/version/7", headers={"Accept": "text/html"}, follow_redirects=False)
    assert html.status_code == 303 and "verify?service=chatterbox&version=7" in html.headers["location"]
    assert client.get("/id/service/nope", headers={"Accept": "text/turtle"}).status_code == 404
    assert "PolicyVersion" in client.get("/ontology").text


def test_operator_endpoints_need_a_token(client):
    assert client.get("/api/operator/queue").status_code == 401
    assert client.get("/api/operator/queue", headers=auth("ct_wrong")).status_code == 401


def test_adding_services(client, operator_token):
    r = client.post("/api/operator/services", json={"service": "TotallyNewApp"}, headers=auth(operator_token))
    assert r.status_code == 400 and "agreed service list" in r.json()["detail"]
    r = client.post("/api/operator/services", json={"service": "quickbite"}, headers=auth(operator_token))
    assert r.status_code == 201 and r.json()["serviceId"] == 102
    services = client.get("/api/operator/services", headers=auth(operator_token)).json()
    assert {s["slug"] for s in services["tracked"]} == {"chatterbox", "quickbite"}
    assert client.delete("/api/operator/services/quickbite", headers=auth(operator_token)).json()["active"] is False


def test_review_flow_over_http(client, operator_token):
    from clausetrail.api.deps import set_llm_override

    set_llm_override(FakeLLM(overrides={"(section 2)": (["ServiceProviders"], 0.5)}))
    client.post("/api/operator/services", json={"service": "streamly"}, headers=auth(operator_token))
    from seed import fillers

    files = {"file": ("snap.txt", "Streamly privacy\n" + "\n".join(fillers(6)), "text/plain")}
    r = client.post("/api/operator/services/streamly/snapshot", data={"source_url": "https://streamly.example/privacy"}, files=files, headers=auth(operator_token))
    assert r.status_code == 201 and r.json()["created"]

    queue = client.get("/api/operator/queue", headers=auth(operator_token)).json()
    low = queue["lowConfidence"]
    assert len(low) == 1 and low[0]["confidence"] == 0.5
    version_id = low[0]["versionId"]
    assert client.post(f"/api/operator/versions/{version_id}/publish", headers=auth(operator_token)).status_code == 409

    r = client.post(f"/api/operator/clauses/{low[0]['id']}/correct", json={"concepts": ["NotAConcept"]}, headers=auth(operator_token))
    assert r.status_code == 409
    r = client.post(f"/api/operator/clauses/{low[0]['id']}/correct", json={"concepts": ["ServiceProviders", "Analytics"]}, headers=auth(operator_token))
    assert r.status_code == 200 and r.json()["reviewStatus"] == "corrected"
    r = client.post(f"/api/operator/versions/{version_id}/publish", headers=auth(operator_token))
    assert r.status_code == 200 and r.json()["status"] == "published"
    assert client.get("/api/services/streamly").json()["timeline"][0]["status"] == "published"


def test_recrawl_reports_what_happened(client, operator_token, monkeypatch):
    """A manual re-crawl is a run the operator can follow: queued, then what each URL gave."""
    import httpx

    from clausetrail.api import operator as op_api
    from clausetrail.config import get_settings
    from clausetrail.crawler.fetch import Fetcher
    from seed import fillers

    html = "<main><h1>Streamly privacy</h1>" + "".join(f"<p>{line}</p>" for line in fillers(6)) + "</main>"

    def handler(request):
        if request.url.path.endswith("/terms"):
            return httpx.Response(404, text="gone")
        return httpx.Response(200, text=html)

    def fake_fetcher():
        settings = get_settings().model_copy(update={"crawl_min_delay_s": 0.0, "crawl_respect_robots": False, "headless_fallback": False})
        return Fetcher(settings=settings, client=httpx.Client(transport=httpx.MockTransport(handler)), sleep=lambda s: None, headless=None)

    monkeypatch.setattr(op_api, "Fetcher", fake_fetcher)
    client.post("/api/operator/services", json={"service": "streamly"}, headers=auth(operator_token))
    r = client.post("/api/operator/services/streamly/crawl", headers=auth(operator_token))
    assert r.status_code == 202
    queued = r.json()["run"]
    assert queued["outcome"] == "queued" and queued["lines"] == ["queued by Club operator"]

    run = client.get(f"/api/operator/crawl-runs/{queued['id']}", headers=auth(operator_token)).json()
    assert run["outcome"] in ("ok", "partial") and run["endedAt"]
    assert any("new version v1" in line and "words" in line for line in run["lines"])
    assert len(run["newVersions"]) == 1 and run["newVersions"][0]["versionNo"] == 1 and run["newVersions"][0]["status"]

    again = client.post("/api/operator/services/streamly/crawl", headers=auth(operator_token)).json()["run"]
    run2 = client.get(f"/api/operator/crawl-runs/{again['id']}", headers=auth(operator_token)).json()
    assert any("unchanged" in line for line in run2["lines"]) and run2["newVersions"] == []

    history = client.get("/api/operator/crawl-runs", params={"service": "streamly"}, headers=auth(operator_token)).json()
    assert [h["id"] for h in history][:2] == [again["id"], queued["id"]]
    tracked = {s["slug"]: s for s in client.get("/api/operator/services", headers=auth(operator_token)).json()["tracked"]}
    assert tracked["streamly"]["lastCrawl"]["id"] == again["id"]
    assert client.get("/api/operator/crawl-runs/99999", headers=auth(operator_token)).status_code == 404


def test_paused_pipeline_leaves_new_versions_captured(client, operator_token, monkeypatch):
    from clausetrail.api import operator as op_api
    from clausetrail.config import get_settings

    calls = []
    monkeypatch.setattr(op_api, "process_pending", lambda *a, **k: calls.append(1) or [])
    monkeypatch.setenv("PIPELINE_PAUSED", "true")
    get_settings.cache_clear()
    try:
        op_api._process()
        assert calls == []
    finally:
        monkeypatch.delenv("PIPELINE_PAUSED")
        get_settings.cache_clear()
