"""Tracker-operator API: review queue, publication, service list, re-crawls and snapshots."""

from __future__ import annotations

import logging

from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, HTTPException, UploadFile, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..chain.anchor import retry_anchor
from ..config import Settings
from ..crawler.capture import capture_snapshot, crawl_service
from ..crawler.fetch import Fetcher
from ..db import session_scope
from ..graph.ontology import get_ontology
from ..graph.store import GraphStore, get_store
from ..models import iso, utcnow, Clause, CrawlRun, ExtractionRun, Operator, PolicyVersion, Service, VersionState
from ..pipeline.process import (
    PipelineError,
    approve_clause,
    approve_publication,
    correct_clause,
    process_pending,
    reject_clause,
    reject_version,
    review_queue,
)
from ..registry import NotAgreed, add_service, load_agreed, retire_service
from .deps import db_session, graph_store, llm_dep, require_operator, service_or_404, settings_dep

log = logging.getLogger(__name__)
router = APIRouter(prefix="/api/operator", tags=["operator"])


def _clause_dict(c: Clause) -> dict:
    onto = get_ontology()
    return {
        "id": c.id,
        "clauseId": c.clause_id,
        "service": c.version.service.slug,
        "serviceName": c.version.service.name,
        "versionId": c.version_id,
        "versionNo": c.version.version_no,
        "position": c.position,
        "text": c.text,
        "confidence": c.confidence,
        "reviewStatus": c.review_status,
        "concepts": [{"id": cid, "label": onto.label(cid), "kind": onto.get(cid).kind_label if onto.get(cid) else ""} for cid in c.concepts],
    }


def _version_dict(session: Session, v: PolicyVersion) -> dict:
    last_run = session.scalar(select(ExtractionRun).where(ExtractionRun.version_id == v.id).order_by(ExtractionRun.id.desc()).limit(1))
    return {
        "id": v.id,
        "service": v.service.slug,
        "serviceName": v.service.name,
        "versionNo": v.version_no,
        "sourceUrl": v.source_url,
        "capturedAt": iso(v.captured_at),
        "status": v.status,
        "pendingClauses": sum(1 for c in v.clauses if c.review_status == "pending"),
        "clauseCount": len(v.clauses),
        "rejectionReason": v.rejection_reason,
        "anchorError": v.anchor_error,
        "lastRun": {"attempt": last_run.attempt, "outcome": last_run.outcome, "model": last_run.model_name, "report": last_run.report[:4000]} if last_run else None,
    }


@router.get("/me")
def me(op: Operator = Depends(require_operator)) -> dict:
    return {"id": op.id, "name": op.name, "role": op.role}


@router.get("/queue")
def queue(op: Operator = Depends(require_operator), session: Session = Depends(db_session)) -> dict:
    q = review_queue(session)
    return {
        "lowConfidence": [_clause_dict(c) for c in q["low_confidence"]],
        "inReview": [_version_dict(session, v) for v in q["in_review"]],
        "rejected": [_version_dict(session, v) for v in q["rejected"]],
        "anchorPending": [_version_dict(session, v) for v in q["anchor_pending"]],
    }


def _clause_or_404(session: Session, clause_id: int) -> Clause:
    c = session.get(Clause, clause_id)
    if c is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "no such clause")
    return c


def _version_or_404(session: Session, version_id: int) -> PolicyVersion:
    v = session.get(PolicyVersion, version_id)
    if v is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "no such version")
    return v


def _guard(fn, *args):
    try:
        return fn(*args)
    except PipelineError as exc:
        raise HTTPException(status.HTTP_409_CONFLICT, str(exc)) from exc


@router.post("/clauses/{clause_id}/approve")
def approve(clause_id: int, op: Operator = Depends(require_operator), session: Session = Depends(db_session)) -> dict:
    return _clause_dict(_guard(approve_clause, session, _clause_or_404(session, clause_id), op))


@router.post("/clauses/{clause_id}/reject")
def reject(clause_id: int, op: Operator = Depends(require_operator), session: Session = Depends(db_session)) -> dict:
    return _clause_dict(_guard(reject_clause, session, _clause_or_404(session, clause_id), op))


class CorrectRequest(BaseModel):
    concepts: list[str] = Field(min_length=1, max_length=8)


@router.post("/clauses/{clause_id}/correct")
def correct(clause_id: int, body: CorrectRequest, op: Operator = Depends(require_operator), session: Session = Depends(db_session)) -> dict:
    return _clause_dict(_guard(correct_clause, session, _clause_or_404(session, clause_id), body.concepts, op))


def _anchor_soon(background: BackgroundTasks, session: Session) -> None:
    """Demo API only: anchor right after publishing (the live tracker leaves it to the worker)."""
    from ..config import get_settings

    if get_settings().demo_mode:
        from ..demo.world import anchor_now

        session.commit()  # the background job reads the version from its own session
        background.add_task(anchor_now)


@router.post("/versions/{version_id}/publish")
def publish_version(
    version_id: int,
    background: BackgroundTasks,
    op: Operator = Depends(require_operator),
    session: Session = Depends(db_session),
    store: GraphStore = Depends(graph_store),
) -> dict:
    v = _guard(approve_publication, session, _version_or_404(session, version_id), op, store)
    _anchor_soon(background, session)
    return _version_dict(session, v)


class RejectRequest(BaseModel):
    reason: str = Field(default="", max_length=1000)


@router.post("/versions/{version_id}/reject")
def reject_version_route(version_id: int, body: RejectRequest, op: Operator = Depends(require_operator), session: Session = Depends(db_session)) -> dict:
    v = _guard(reject_version, session, _version_or_404(session, version_id), op, body.reason)
    return _version_dict(session, v)


@router.post("/versions/{version_id}/retry-anchor")
def retry_anchor_route(version_id: int, background: BackgroundTasks, op: Operator = Depends(require_operator), session: Session = Depends(db_session)) -> dict:
    v = _version_or_404(session, version_id)
    if v.state != VersionState.ANCHOR_PENDING:
        raise HTTPException(status.HTTP_409_CONFLICT, f"version is {v.status}, not anchor pending")
    retry_anchor(session, v)
    _anchor_soon(background, session)
    return _version_dict(session, v)


# -------------------------------------------------------------- services

def _last_crawl(session: Session, service_id: int) -> dict | None:
    run = session.scalar(select(CrawlRun).where(CrawlRun.service_id == service_id).order_by(CrawlRun.id.desc()).limit(1))
    return crawl_run_dict(session, run) if run is not None else None


@router.get("/services")
def list_services(op: Operator = Depends(require_operator), session: Session = Depends(db_session), settings: Settings = Depends(settings_dep)) -> dict:
    tracked = {s.slug: s for s in session.scalars(select(Service))}
    agreed = load_agreed(settings.agreed_services_csv)
    return {
        "tracked": [
            {
                "slug": s.slug, "name": s.name, "category": s.category, "policyUrls": s.policy_urls, "active": s.active, "serviceId": s.id,
                "lastCrawl": _last_crawl(session, s.id),
            }
            for s in sorted(tracked.values(), key=lambda s: s.name)
        ],
        "agreed": [
            {"slug": a.slug, "name": a.name, "category": a.category, "policyUrls": list(a.policy_urls), "allowedDomains": list(a.allowed_domains), "tracked": a.slug in tracked and tracked[a.slug].active}
            for a in sorted(agreed.values(), key=lambda a: a.name)
        ],
    }


class AddServiceRequest(BaseModel):
    service: str = Field(min_length=1, max_length=200)
    policyUrls: list[str] | None = None


@router.post("/services", status_code=status.HTTP_201_CREATED)
def add_service_route(body: AddServiceRequest, op: Operator = Depends(require_operator), session: Session = Depends(db_session)) -> dict:
    try:
        s = add_service(session, body.service, body.policyUrls)
    except NotAgreed as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(exc)) from exc
    return {"slug": s.slug, "name": s.name, "policyUrls": s.policy_urls, "active": s.active, "serviceId": s.id}


@router.delete("/services/{slug}")
def remove_service_route(slug: str, op: Operator = Depends(require_operator), session: Session = Depends(db_session)) -> dict:
    service_or_404(session, slug)
    s = retire_service(session, slug)
    return {"slug": s.slug, "active": s.active}


def _crawl_and_process(slug: str, run_id: int | None = None) -> None:
    """Background job: fetch now, then run the clause pipeline on whatever changed."""
    try:
        if run_id is not None:
            with session_scope() as session:  # committed at once, so the operator page can show "fetching"
                run = session.get(CrawlRun, run_id)
                if run is not None:
                    run.outcome = "running"
        with session_scope() as session:
            service = session.scalar(select(Service).where(Service.slug == slug))
            if service is None:
                return
            run = session.get(CrawlRun, run_id) if run_id is not None else None
            crawl_service(session, service, Fetcher(), trigger="manual", run=run)
    except Exception as exc:  # pragma: no cover - background
        log.exception("manual re-crawl of %s failed", slug)
        if run_id is not None:
            with session_scope() as session:
                run = session.get(CrawlRun, run_id)
                if run is not None:
                    run.outcome, run.ended_at = "failed", utcnow()
                    run.log = (run.log or "") + f"the crawl stopped with an error: {exc}\n"
        return
    try:
        _process()
    except Exception:  # pragma: no cover - background
        log.exception("processing after the re-crawl of %s failed", slug)


def _process() -> None:
    from ..config import get_settings
    from .deps import llm_dep as _llm

    if get_settings().pipeline_paused:
        log.info("pipeline paused; the new version waits in 'captured'")
        return
    llm = _llm(get_settings())
    if llm is None:
        log.warning("LLM is not configured; new versions wait in 'captured'")
        return
    with session_scope() as session:
        process_pending(session, llm, get_store())
    if get_settings().demo_mode:  # the demo API anchors what was auto-published at once
        from ..demo.world import anchor_now

        anchor_now()


@router.post("/services/{slug}/crawl", status_code=status.HTTP_202_ACCEPTED)
def trigger_crawl(slug: str, background: BackgroundTasks, op: Operator = Depends(require_operator), session: Session = Depends(db_session)) -> dict:
    service = service_or_404(session, slug, active_only=True)
    run = CrawlRun(service_id=service.id, trigger="manual", started_at=utcnow(), outcome="queued", log=f"queued by {op.name}\n")
    session.add(run)
    session.commit()  # the background job picks the run up from its own session
    background.add_task(_crawl_and_process, service.slug, run.id)
    return {"queued": True, "service": service.slug, "run": crawl_run_dict(session, run)}


def _waiting_reason(session: Session, v: PolicyVersion) -> str:
    """Why a captured version has not been processed yet, from its latest extraction attempt."""
    from ..config import get_settings

    if get_settings().pipeline_paused:
        return "the AI step is paused by the operator (PIPELINE_PAUSED)"
    last = session.scalar(select(ExtractionRun).where(ExtractionRun.version_id == v.id).order_by(ExtractionRun.id.desc()).limit(1))
    if last is None:
        return ""
    if last.outcome == "error":
        return last.report.removeprefix("LLM call failed: ")[:400]
    if last.outcome == "invalid":
        return f"attempt {last.attempt} failed the SHACL check; it is tried once more"
    return ""


def crawl_run_dict(session: Session, run: CrawlRun) -> dict:
    service = session.get(Service, run.service_id)
    versions = session.scalars(select(PolicyVersion).where(PolicyVersion.crawl_run_id == run.id).order_by(PolicyVersion.version_no)).all()
    return {
        "id": run.id,
        "service": service.slug if service else None,
        "serviceName": service.name if service else None,
        "trigger": run.trigger,
        "outcome": run.outcome,
        "startedAt": iso(run.started_at),
        "endedAt": iso(run.ended_at) if run.ended_at else None,
        "lines": [line for line in (run.log or "").splitlines() if line.strip()],
        "newVersions": [
            {
                "versionId": v.id,
                "versionNo": v.version_no,
                "sourceUrl": v.source_url,
                "docHash": v.doc_hash,
                "status": v.status,
                "waitingReason": _waiting_reason(session, v) if v.status in (VersionState.CAPTURED.value, VersionState.INVALID.value) else "",
            }
            for v in versions
        ],
    }


@router.get("/crawl-runs")
def list_crawl_runs(service: str | None = None, limit: int = 10, op: Operator = Depends(require_operator), session: Session = Depends(db_session)) -> list[dict]:
    q = select(CrawlRun).order_by(CrawlRun.id.desc()).limit(max(1, min(limit, 50)))
    if service:
        q = q.where(CrawlRun.service_id == service_or_404(session, service).id)
    return [crawl_run_dict(session, r) for r in session.scalars(q)]


@router.get("/crawl-runs/{run_id}")
def get_crawl_run(run_id: int, op: Operator = Depends(require_operator), session: Session = Depends(db_session)) -> dict:
    run = session.get(CrawlRun, run_id)
    if run is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "no such crawl run")
    return crawl_run_dict(session, run)


@router.post("/services/{slug}/snapshot", status_code=status.HTTP_201_CREATED)
async def upload_snapshot(
    slug: str,
    background: BackgroundTasks,
    source_url: str = Form(...),
    file: UploadFile = File(...),
    op: Operator = Depends(require_operator),
    session: Session = Depends(db_session),
) -> dict:
    """Manual snapshot upload for pages the crawler cannot fetch."""
    service = service_or_404(session, slug, active_only=True)
    raw = await file.read()
    if len(raw) > 5_000_000:
        raise HTTPException(status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, "file too large")
    try:
        version = capture_snapshot(session, service, source_url, raw.decode("utf-8", errors="replace"))
    except ValueError as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(exc)) from exc
    session.commit()  # the background job reads the new version from its own session
    if version is not None:
        background.add_task(_process)
    return {"created": version is not None, "versionNo": version.version_no if version else None}


__all__ = ["router", "llm_dep"]
