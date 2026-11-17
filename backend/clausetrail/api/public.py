"""Public API: service search, version history and timeline, comparison/export, Q&A, verification data."""

from __future__ import annotations

from datetime import date

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from fastapi.responses import PlainTextResponse, Response
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..chain.merkle import merkle_proof, merkle_root
from ..config import Settings
from ..crawler.normalise import normalise_any, sha256_hex, word_count
from ..graph.changes import changed_categories, compute_changes, export_change_set, items_from_change_graph
from ..graph.namespaces import iris
from ..graph.ontology import get_ontology
from ..graph.store import GraphStore
from ..models import iso, PUBLIC_STATES, PolicyVersion, Service
from ..pipeline.llm import LLM
from ..qa.answer import DISCLAIMER, answer_question, group_changes
from .deps import db_session, graph_store, llm_dep, service_or_404, settings_dep

router = APIRouter(prefix="/api", tags=["public"])

PUBLIC = [s.value for s in PUBLIC_STATES]


def _etherscan_tx(settings: Settings, tx: str | None) -> str | None:
    return f"{settings.etherscan_base_url.rstrip('/')}/tx/{tx}" if tx else None


def version_summary(v: PolicyVersion, settings: Settings) -> dict:
    return {
        "id": v.id,
        "versionNo": v.version_no,
        "capturedAt": iso(v.captured_at),
        "sourceUrl": v.source_url,
        "docHash": v.doc_hash,
        "status": v.status,
        "iri": str(iris.version(v.service.slug, v.version_no)),
        "anchorTx": v.anchor_tx,
        "anchorUrl": _etherscan_tx(settings, v.anchor_tx),
        "blockTime": iso(v.anchor_block_time),
        "clauseRoot": v.clause_root,
    }


def _public_versions(session: Session, service: Service) -> list[PolicyVersion]:
    return list(
        session.scalars(
            select(PolicyVersion)
            .where(PolicyVersion.service_id == service.id, PolicyVersion.status.in_(PUBLIC))
            .order_by(PolicyVersion.captured_at, PolicyVersion.version_no)
        )
    )


def _public_version_or_404(session: Session, service: Service, version_no: int) -> PolicyVersion:
    v = session.scalar(select(PolicyVersion).where(PolicyVersion.service_id == service.id, PolicyVersion.version_no == version_no))
    if v is None or v.status not in PUBLIC:
        raise HTTPException(status.HTTP_404_NOT_FOUND, f"version {version_no} of {service.slug} is not published")
    return v


def _timeline(session: Session, store: GraphStore, service: Service, settings: Settings) -> list[dict]:
    versions = _public_versions(session, service)
    changes_graph = store.graph(iris.changes_graph(service.slug))
    out = []
    for v in versions:
        prev = next((p for p in reversed(versions) if p.source_url == v.source_url and p.version_no < v.version_no), None)
        entry = version_summary(v, settings)
        entry["previousVersionNo"] = prev.version_no if prev else None
        if prev is not None:
            vg = store.union(iris.version_graph(service.slug, prev.version_no), iris.version_graph(service.slug, v.version_no))
            items = items_from_change_graph(changes_graph, vg, service.slug, v.version_no)
            entry["changedCategories"] = changed_categories(items)
            entry["changeCount"] = len(group_changes(items))
        else:
            entry["changedCategories"] = []
            entry["changeCount"] = 0
        out.append(entry)
    return out


def _service_card(session: Session, store: GraphStore, service: Service, settings: Settings) -> dict:
    latest = session.scalar(
        select(PolicyVersion)
        .where(PolicyVersion.service_id == service.id, PolicyVersion.status.in_(PUBLIC))
        .order_by(PolicyVersion.captured_at.desc())
        .limit(1)
    )
    count = session.scalar(select(func.count()).select_from(PolicyVersion).where(PolicyVersion.service_id == service.id, PolicyVersion.status.in_(PUBLIC)))
    card = {"slug": service.slug, "name": service.name, "category": service.category, "versionCount": count or 0, "latestVersion": None}
    if latest is not None:
        card["latestVersion"] = version_summary(latest, settings)
    return card


# ------------------------------------------------------------------ meta

@router.get("/health")
def health() -> dict:
    return {"ok": True}


@router.get("/config")
def config(settings: Settings = Depends(settings_dep)) -> dict:
    return {
        "chainId": settings.chain_id,
        "contractAddress": settings.policy_anchor_address or None,
        "publicRpcUrl": settings.public_rpc_url,
        "etherscanBaseUrl": settings.etherscan_base_url,
        "publicBaseIri": settings.public_base_iri,
        "disclaimer": DISCLAIMER,
        "confidenceThreshold": settings.confidence_threshold,
    }


@router.get("/concepts")
def concepts() -> list[dict]:
    onto = get_ontology()
    return [c.as_dict() for c in sorted(onto.concepts.values(), key=lambda c: (c.scheme, c.top, c.broader is not None, c.label))]


# -------------------------------------------------------------- services

@router.get("/services")
def search_services(
    q: str = Query(default="", max_length=100),
    session: Session = Depends(db_session),
    store: GraphStore = Depends(graph_store),
    settings: Settings = Depends(settings_dep),
) -> list[dict]:
    stmt = select(Service).where(Service.active.is_(True)).order_by(Service.name)
    if q.strip():
        like = f"%{q.strip().lower()}%"
        stmt = stmt.where(func.lower(Service.name).like(like) | func.lower(Service.slug).like(like) | func.lower(Service.category).like(like))
    return [_service_card(session, store, s, settings) for s in session.scalars(stmt)]


@router.get("/services/recent")
def recently_changed(
    limit: int = Query(default=8, ge=1, le=50),
    session: Session = Depends(db_session),
    store: GraphStore = Depends(graph_store),
    settings: Settings = Depends(settings_dep),
) -> list[dict]:
    """Services whose latest published version changed something, newest first."""
    out = []
    for service in session.scalars(select(Service).where(Service.active.is_(True))):
        timeline = _timeline(session, store, service, settings)
        changed = [t for t in timeline if t["previousVersionNo"] is not None]
        if changed:
            last = changed[-1]
            out.append({"slug": service.slug, "name": service.name, "category": service.category, "version": last})
    out.sort(key=lambda e: e["version"]["capturedAt"], reverse=True)
    return out[:limit]


@router.get("/services/{slug}")
def service_page(
    slug: str,
    session: Session = Depends(db_session),
    store: GraphStore = Depends(graph_store),
    settings: Settings = Depends(settings_dep),
) -> dict:
    service = service_or_404(session, slug)
    timeline = _timeline(session, store, service, settings)
    return {
        "slug": service.slug,
        "name": service.name,
        "category": service.category,
        "active": service.active,
        "serviceId": service.id,
        "policyUrls": service.policy_urls,
        "iri": str(iris.service(service.slug)),
        "timeline": timeline,
    }


@router.get("/services/{slug}/versions")
def version_history(slug: str, session: Session = Depends(db_session), settings: Settings = Depends(settings_dep)) -> list[dict]:
    """Every captured version of the service with capture date and hash (all states)."""
    service = service_or_404(session, slug)
    versions = session.scalars(select(PolicyVersion).where(PolicyVersion.service_id == service.id).order_by(PolicyVersion.version_no))
    return [version_summary(v, settings) for v in versions]


@router.get("/services/{slug}/versions/{version_no}")
def version_detail(slug: str, version_no: int, session: Session = Depends(db_session), settings: Settings = Depends(settings_dep)) -> dict:
    service = service_or_404(session, slug)
    v = _public_version_or_404(session, service, version_no)
    onto = get_ontology()
    data = version_summary(v, settings)
    data["clauses"] = [
        {
            "id": c.clause_id,
            "position": c.position,
            "text": c.text,
            "clauseHash": c.clause_hash,
            "confidence": c.confidence,
            "reviewed": c.reviewed,
            "concepts": [{"id": cid, "label": onto.label(cid)} for cid in c.concepts],
            "iri": str(iris.clause(service.slug, v.version_no, c.position)),
        }
        for c in v.clauses
        if c.review_status != "rejected"
    ]
    return data


@router.get("/services/{slug}/versions/{version_no}/text", response_class=PlainTextResponse)
def version_text(slug: str, version_no: int, session: Session = Depends(db_session)) -> PlainTextResponse:
    service = service_or_404(session, slug)
    v = _public_version_or_404(session, service, version_no)
    filename = f"{slug}-v{version_no}.txt"
    return PlainTextResponse(v.text, headers={"Content-Disposition": f'inline; filename="{filename}"'})


@router.get("/services/{slug}/versions/{version_no}/clauses/{position}/proof")
def clause_proof(slug: str, version_no: int, position: int, session: Session = Depends(db_session), settings: Settings = Depends(settings_dep)) -> dict:
    """Merkle proof that one clause belongs to an anchored version."""
    service = service_or_404(session, slug)
    v = _public_version_or_404(session, service, version_no)
    clauses = [c for c in v.clauses if c.review_status != "rejected"]
    index = next((i for i, c in enumerate(clauses) if c.position == position), None)
    if index is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "no such clause")
    hashes = [c.clause_hash for c in clauses]
    return {
        "clauseId": clauses[index].clause_id,
        "clauseHash": hashes[index],
        "proof": merkle_proof(hashes, index),
        "clauseRoot": merkle_root(hashes),
        "anchoredRoot": v.clause_root,
        "anchorTx": v.anchor_tx,
        "anchorUrl": _etherscan_tx(settings, v.anchor_tx),
    }


def _pair(session: Session, service: Service, from_no: int, to_no: int) -> tuple[PolicyVersion, PolicyVersion]:
    a = _public_version_or_404(session, service, from_no)
    b = _public_version_or_404(session, service, to_no)
    if a.source_url != b.source_url:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "both versions must be of the same policy document")
    if a.version_no == b.version_no:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "pick two different versions")
    return (a, b) if a.version_no < b.version_no else (b, a)


@router.get("/services/{slug}/compare")
def compare(
    slug: str,
    from_no: int = Query(alias="from"),
    to_no: int = Query(alias="to"),
    session: Session = Depends(db_session),
    store: GraphStore = Depends(graph_store),
    settings: Settings = Depends(settings_dep),
) -> dict:
    """Change set between two versions, grouped by privacy category."""
    service = service_or_404(session, slug)
    a, b = _pair(session, service, from_no, to_no)
    graph = store.union(iris.version_graph(slug, a.version_no), iris.version_graph(slug, b.version_no))
    items = compute_changes(graph, slug, a.version_no, b.version_no)
    categories: dict[str, dict] = {}
    for item in items:
        d = item.as_dict()
        cat = categories.setdefault(d["category"], {"id": d["category"], "label": d["categoryLabel"], "kind": d["kind"], "kindLabel": d["kindLabel"], "changes": []})
        cat["changes"].append(d)
    return {
        "service": slug,
        "from": version_summary(a, settings),
        "to": version_summary(b, settings),
        "changeRecords": len(items),
        "categories": sorted(categories.values(), key=lambda c: (c["kind"], c["label"])),
        "changes": [g.as_dict() for g in group_changes(items)],
    }


@router.get("/services/{slug}/compare.ttl")
def export_turtle(
    slug: str,
    from_no: int = Query(alias="from"),
    to_no: int = Query(alias="to"),
    session: Session = Depends(db_session),
    store: GraphStore = Depends(graph_store),
) -> Response:
    service = service_or_404(session, slug)
    a, b = _pair(session, service, from_no, to_no)
    graph = store.union(iris.version_graph(slug, a.version_no), iris.version_graph(slug, b.version_no))
    items = compute_changes(graph, slug, a.version_no, b.version_no)
    ttl = export_change_set(items, slug, service.name, a.version_no, b.version_no, graph).serialize(format="turtle")
    filename = f"clausetrail-{slug}-v{a.version_no}-v{b.version_no}.ttl"
    return Response(ttl, media_type="text/turtle", headers={"Content-Disposition": f'attachment; filename="{filename}"'})


# ------------------------------------------------------------------ Q&A

class AskRequest(BaseModel):
    service: str = Field(min_length=1, max_length=64)
    question: str = Field(min_length=3, max_length=500)
    since: date | None = None


@router.post("/ask")
def ask(
    body: AskRequest,
    session: Session = Depends(db_session),
    store: GraphStore = Depends(graph_store),
    llm: LLM | None = Depends(llm_dep),
    settings: Settings = Depends(settings_dep),
) -> dict:
    service = service_or_404(session, body.service, active_only=True)
    result = answer_question(session, store, service, body.question.strip(), llm, since=body.since, settings=settings)
    data = result.as_dict()
    data["serviceName"] = service.name
    return data


# -------------------------------------------------------------- verify

@router.get("/verify/{slug}/{version_no}")
def verify_info(slug: str, version_no: int, session: Session = Depends(db_session), settings: Settings = Depends(settings_dep)) -> dict:
    """What the tracker claims for a version; the web app checks it against the contract itself."""
    service = service_or_404(session, slug)
    v = _public_version_or_404(session, service, version_no)
    data = version_summary(v, settings)
    data.update({"serviceId": service.id, "serviceName": service.name, "contractAddress": settings.policy_anchor_address or None, "chainId": settings.chain_id})
    return data


@router.post("/normalise")
async def normalise(file: UploadFile | None = File(default=None), text: str | None = Form(default=None)) -> dict:
    """Normalise an uploaded page or text exactly like the crawler does, so its hash can be compared."""
    if file is not None:
        raw = await file.read()
        if len(raw) > 5_000_000:
            raise HTTPException(status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, "file too large")
        content = raw.decode("utf-8", errors="replace")
    elif text is not None:
        content = text
    else:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "upload a file or send text")
    normalised = normalise_any(content)
    return {"text": normalised, "docHash": sha256_hex(normalised), "words": word_count(normalised)}
