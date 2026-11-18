"""Clause pipeline: extract -> RDF -> SHACL gate -> review queue -> publish (+ change records)."""

from __future__ import annotations

import logging
from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..config import Settings, get_settings
from ..graph.changes import changes_to_graph, compute_changes
from ..graph.namespaces import iris
from ..graph.ontology import get_ontology
from ..graph.rdf import ClauseData, VersionData, build_version_graph, service_triples
from ..graph.store import GraphStore
from ..graph.validate import ValidationResult, validate_graph
from ..models import (
    PUBLIC_STATES,
    Clause,
    CrawlRun,
    ExtractionRun,
    Operator,
    PolicyVersion,
    Service,
    VersionState,
    utcnow,
)
from .extract import ExtractionResult, describe, extract
from .llm import LLM, PROMPT_VERSION, LLMError

log = logging.getLogger(__name__)


class PipelineError(Exception):
    pass


# ---------------------------------------------------------------- helpers

def _status_for_rdf(version: PolicyVersion) -> str:
    if version.state in PUBLIC_STATES:
        return "Published"
    if version.state == VersionState.REJECTED:
        return "Rejected"
    return "Pending"


def previous_published(session: Session, version: PolicyVersion) -> PolicyVersion | None:
    return session.scalar(
        select(PolicyVersion)
        .where(
            PolicyVersion.service_id == version.service_id,
            PolicyVersion.source_url == version.source_url,
            PolicyVersion.version_no < version.version_no,
            PolicyVersion.status.in_([s.value for s in PUBLIC_STATES]),
        )
        .order_by(PolicyVersion.version_no.desc())
        .limit(1)
    )


def _clause_data(session: Session, clauses: list[Clause]) -> list[ClauseData]:
    operators = {}
    out = []
    for c in sorted(clauses, key=lambda c: c.position):
        if c.review_status == "rejected":
            continue
        reviewed_by = None
        if c.reviewed_by:
            op = operators.get(c.reviewed_by) or session.get(Operator, c.reviewed_by)
            operators[c.reviewed_by] = op
            reviewed_by = (op.id, op.name) if op else None
        out.append(
            ClauseData(
                position=c.position,
                text=c.text,
                clause_hash=c.clause_hash,
                span_start=c.span_start,
                span_end=c.span_end,
                confidence=c.confidence,
                concepts=list(c.concepts),
                reviewed=c.reviewed,
                reviewed_by=reviewed_by,
            )
        )
    return out


def _version_data(
    session: Session,
    version: PolicyVersion,
    run: ExtractionRun,
    clauses: list[ClauseData],
    status: str,
    previous_no: int | None = None,
) -> VersionData:
    service: Service = version.service
    crawl = session.get(CrawlRun, version.crawl_run_id) if version.crawl_run_id else None
    return VersionData(
        service_id=service.id,
        slug=service.slug,
        service_name=service.name,
        policy_urls=list(service.policy_urls) or [version.source_url],
        version_no=version.version_no,
        source_url=version.source_url,
        captured_at=version.captured_at,
        doc_hash=version.doc_hash,
        status=status,
        crawl_run_id=crawl.id if crawl else 0,
        crawl_started_at=crawl.started_at if crawl else version.captured_at,
        extraction_run_id=run.id,
        model_name=run.model_name,
        prompt_version=run.prompt_version,
        extraction_started_at=run.started_at,
        clauses=clauses,
        previous_version_no=previous_no,
    )


def latest_valid_run(session: Session, version: PolicyVersion) -> ExtractionRun:
    run = session.scalar(
        select(ExtractionRun)
        .where(ExtractionRun.version_id == version.id, ExtractionRun.outcome == "valid")
        .order_by(ExtractionRun.id.desc())
        .limit(1)
    )
    if run is None:
        raise PipelineError(f"version {version.id} has no valid extraction run")
    return run


def version_graph(session: Session, version: PolicyVersion, status: str | None = None):
    run = latest_valid_run(session, version)
    prev = previous_published(session, version)
    return build_version_graph(
        _version_data(session, version, run, _clause_data(session, list(version.clauses)), status or _status_for_rdf(version), prev.version_no if prev else None)
    )


# ------------------------------------------------------------ extraction

def _drafts_to_clause_data(result: ExtractionResult) -> list[ClauseData]:
    return [
        ClauseData(
            position=d.position,
            text=d.text,
            clause_hash=d.clause_hash,
            span_start=d.span_start,
            span_end=d.span_end,
            confidence=d.confidence,
            concepts=d.concepts,
        )
        for d in result.clauses
    ]


def process_version(
    session: Session,
    version: PolicyVersion,
    llm: LLM,
    store: GraphStore,
    settings: Settings | None = None,
) -> PolicyVersion:
    """Run the clause pipeline on a captured version.

    Invalid LLM output is retried once; a second failure rejects the version and
    puts it in the operator's review queue with the SHACL report.
    """
    settings = settings or get_settings()
    if version.state not in (VersionState.CAPTURED, VersionState.INVALID):
        raise PipelineError(f"version {version.id} is {version.status}, not waiting for extraction")

    while True:
        attempt = version.extraction_attempts + 1
        run = ExtractionRun(version_id=version.id, attempt=attempt, model_name=llm.model_name, prompt_version=PROMPT_VERSION, started_at=utcnow())
        session.add(run)
        session.flush()
        try:
            # the retry gets fresh answers (its own cache tag) and resumes from them if a run is cut short
            result = extract(version.text, llm, session=session, cache_tag="" if attempt == 1 else f"attempt{attempt}")
        except LLMError as exc:
            run.outcome = "error"
            run.report = f"LLM call failed: {exc}"
            run.ended_at = utcnow()
            log.error("extraction of version %s failed: %s", version.id, exc)
            session.flush()
            return version  # stays captured/invalid; the next scheduled run tries again
        run.model_name = llm.models_used()
        version.extraction_attempts = attempt
        version.transition(VersionState.EXTRACTED)

        clause_data = _drafts_to_clause_data(result)
        if not clause_data:
            validation = ValidationResult(False, "Extraction returned no clause classified with an ontology concept.", 1)
        else:
            validation = validate_graph(build_version_graph(_version_data(session, version, run, clause_data, "Pending")))
        run.ended_at = utcnow()

        if validation.conforms:
            run.outcome = "valid"
            run.report = describe(result)
            break

        run.outcome = "invalid"
        run.report = validation.report
        if result.unlocated:
            run.report += "\n\nClauses not found verbatim in the document:\n" + "\n".join(f"- {t[:200]}" for t in result.unlocated)
        version.transition(VersionState.INVALID)
        log.warning("version %s: extraction attempt %s failed SHACL validation (%s violations)", version.id, attempt, validation.violations)
        if attempt >= 2:
            version.transition(VersionState.REJECTED)
            version.rejection_reason = "LLM output failed SHACL validation twice:\n" + validation.summary()
            log.error("version %s rejected: %s", version.id, version.rejection_reason)
            session.flush()
            return version
        session.flush()

    # valid: store clauses
    threshold = settings.confidence_threshold
    for d in result.clauses:
        low = d.confidence < threshold
        session.add(
            Clause(
                version_id=version.id,
                extraction_run_id=run.id,
                position=d.position,
                text=d.text,
                clause_hash=d.clause_hash,
                span_start=d.span_start,
                span_end=d.span_end,
                confidence=d.confidence,
                concepts=list(d.concepts),
                proposed_concepts=list(d.concepts),
                review_status="pending" if low else "auto",
            )
        )
    version.transition(VersionState.VALIDATED)
    session.flush()
    session.refresh(version)

    if any(c.review_status == "pending" for c in version.clauses):
        version.transition(VersionState.IN_REVIEW)
        session.flush()
        return version
    return publish(session, version, store)


def process_pending(session: Session, llm: LLM, store: GraphStore) -> list[PolicyVersion]:
    versions = list(
        session.scalars(
            select(PolicyVersion)
            .where(PolicyVersion.status.in_([VersionState.CAPTURED.value, VersionState.INVALID.value]))
            .order_by(PolicyVersion.captured_at)
        )
    )
    done = []
    for v in versions:
        status_before = v.status
        attempts_before = v.extraction_attempts
        process_version(session, v, llm, store)
        done.append(v)
        if v.status == status_before and v.extraction_attempts == attempts_before:
            # the LLM call itself failed (e.g. daily rate limit): leave the rest for the next run
            log.warning("LLM unavailable; %d version(s) wait for the next pipeline run", len(versions) - len(done))
            break
    return done


# --------------------------------------------------------------- publish

def publish(session: Session, version: PolicyVersion, store: GraphStore) -> PolicyVersion:
    """Load the version into the RDF graph and compute change records against the previous one."""
    if version.state not in (VersionState.VALIDATED, VersionState.APPROVED):
        raise PipelineError(f"version {version.id} is {version.status}; only validated or approved versions can be published")
    if not any(c.review_status != "rejected" for c in version.clauses):
        raise PipelineError("every clause was rejected; reject the version instead")

    prev = previous_published(session, version)
    graph = version_graph(session, version, status="Published")
    if version.state == VersionState.APPROVED:
        # operator corrections changed the clauses since the extraction was validated
        check = validate_graph(graph)
        if not check.conforms:
            raise PipelineError("version graph does not conform to the SHACL shapes:\n" + check.summary())

    service = version.service
    with store.transaction():
        store.replace_graph(iris.version_graph(service.slug, version.version_no), graph)
        svc_graph = type(graph)()
        service_triples(svc_graph, service.id, service.slug, service.name, list(service.policy_urls), service.category)
        store.add_to_graph(iris.services_graph(), svc_graph)
        if prev is not None:
            pair = store.union(
                iris.version_graph(service.slug, prev.version_no),
                iris.version_graph(service.slug, version.version_no),
            )
            items = compute_changes(pair, service.slug, prev.version_no, version.version_no)
            change_graph = changes_to_graph(items, service.slug, prev.version_no, version.version_no)
            check = validate_graph(change_graph + pair)
            if not check.conforms:
                raise PipelineError("change records do not conform to the SHACL shapes:\n" + check.summary())
            store.add_to_graph(iris.changes_graph(service.slug), change_graph)

    version.transition(VersionState.PUBLISHED)
    version.published_at = utcnow()
    session.flush()
    return version


# ---------------------------------------------------------------- review

@dataclass
class ReviewItem:
    clause: Clause
    version: PolicyVersion


def review_queue(session: Session) -> dict:
    low = list(
        session.scalars(
            select(Clause)
            .join(PolicyVersion)
            .where(Clause.review_status == "pending", PolicyVersion.status == VersionState.IN_REVIEW.value)
            .order_by(PolicyVersion.captured_at, Clause.position)
        )
    )
    in_review = list(session.scalars(select(PolicyVersion).where(PolicyVersion.status == VersionState.IN_REVIEW.value)))
    rejected = list(session.scalars(select(PolicyVersion).where(PolicyVersion.status == VersionState.REJECTED.value).order_by(PolicyVersion.captured_at.desc())))
    pending_anchor = list(session.scalars(select(PolicyVersion).where(PolicyVersion.status == VersionState.ANCHOR_PENDING.value)))
    return {"low_confidence": low, "in_review": in_review, "rejected": rejected, "anchor_pending": pending_anchor}


def _require_in_review(clause: Clause) -> None:
    if clause.version.state != VersionState.IN_REVIEW:
        raise PipelineError(f"version v{clause.version.version_no} is {clause.version.status}, not in review")


def approve_clause(session: Session, clause: Clause, operator: Operator) -> Clause:
    _require_in_review(clause)
    clause.review_status = "approved"
    clause.reviewed_by = operator.id
    clause.reviewed_at = utcnow()
    session.flush()
    return clause


def correct_clause(session: Session, clause: Clause, concepts: list[str], operator: Operator) -> Clause:
    _require_in_review(clause)
    onto = get_ontology()
    unknown = [c for c in concepts if onto.get(c) is None or onto.get(c).deprecated]
    if not concepts or unknown:
        raise PipelineError(f"unknown or retired concepts: {', '.join(unknown) or '(none given)'}")
    clause.concepts = list(dict.fromkeys(concepts))
    clause.review_status = "corrected"
    clause.reviewed_by = operator.id
    clause.reviewed_at = utcnow()
    session.flush()
    return clause


def reject_clause(session: Session, clause: Clause, operator: Operator) -> Clause:
    _require_in_review(clause)
    clause.review_status = "rejected"
    clause.reviewed_by = operator.id
    clause.reviewed_at = utcnow()
    session.flush()
    return clause


def approve_publication(session: Session, version: PolicyVersion, operator: Operator, store: GraphStore) -> PolicyVersion:
    if version.state != VersionState.IN_REVIEW:
        raise PipelineError(f"version v{version.version_no} is {version.status}, not in review")
    pending = [c for c in version.clauses if c.review_status == "pending"]
    if pending:
        raise PipelineError(f"{len(pending)} low-confidence clause(s) still need a decision")
    version.transition(VersionState.APPROVED)
    session.flush()
    return publish(session, version, store)


def reject_version(session: Session, version: PolicyVersion, operator: Operator, reason: str) -> PolicyVersion:
    if version.state != VersionState.IN_REVIEW:
        raise PipelineError(f"version v{version.version_no} is {version.status}, not in review")
    version.transition(VersionState.REJECTED)
    version.rejection_reason = f"Rejected by {operator.name}: {reason or 'no reason given'}"
    session.flush()
    return version
