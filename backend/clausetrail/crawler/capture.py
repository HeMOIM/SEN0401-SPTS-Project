"""Capture: crawl a service's policy URLs and store each changed version."""

from __future__ import annotations

import logging
from dataclasses import dataclass, field

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..models import CrawlRun, PolicyVersion, Service, VersionState, utcnow
from ..registry import load_agreed
from .fetch import Fetcher, FetchError
from .normalise import normalise_any, normalise_html, sha256_hex

log = logging.getLogger(__name__)

MIN_POLICY_WORDS = 50


@dataclass
class CrawlOutcome:
    run: CrawlRun
    new_versions: list[PolicyVersion] = field(default_factory=list)
    unchanged: list[str] = field(default_factory=list)
    skipped: list[str] = field(default_factory=list)


def latest_version(session: Session, service_id: int, source_url: str) -> PolicyVersion | None:
    return session.scalar(
        select(PolicyVersion)
        .where(PolicyVersion.service_id == service_id, PolicyVersion.source_url == source_url)
        .order_by(PolicyVersion.version_no.desc())
        .limit(1)
    )


def next_version_no(session: Session, service_id: int) -> int:
    current = session.scalar(select(func.max(PolicyVersion.version_no)).where(PolicyVersion.service_id == service_id))
    return (current or 0) + 1


def save_if_new(
    session: Session,
    service: Service,
    source_url: str,
    text: str,
    run: CrawlRun,
    reprocess_rejected: bool = False,
) -> PolicyVersion | None:
    """Store a new version only when its SHA-256 differs from the last version of this document.

    An operator-triggered re-crawl may re-submit identical text whose last version was
    rejected, so it goes through extraction again as a new version.
    """
    doc_hash = sha256_hex(text)
    last = latest_version(session, service.id, source_url)
    if last is not None and last.doc_hash == doc_hash:
        if not (reprocess_rejected and last.state == VersionState.REJECTED):
            return None
    version = PolicyVersion(
        service_id=service.id,
        version_no=next_version_no(session, service.id),
        source_url=source_url,
        captured_at=utcnow(),
        text=text,
        doc_hash=doc_hash,
        status=VersionState.CAPTURED.value,
        crawl_run_id=run.id,
    )
    session.add(version)
    session.flush()
    return version


def _log(run: CrawlRun, message: str) -> None:
    log.info("crawl run %s: %s", run.id, message)
    run.log = (run.log + message + "\n") if run.log else message + "\n"


def crawl_service(session: Session, service: Service, fetcher: Fetcher, trigger: str = "scheduled", run: CrawlRun | None = None) -> CrawlOutcome:
    """Fetch every policy URL of the service once; ``run`` is a run row created earlier (a queued manual re-crawl)."""
    if run is None:
        run = CrawlRun(service_id=service.id, trigger=trigger, started_at=utcnow())
        session.add(run)
    else:
        run.started_at = utcnow()
    run.outcome = "running"
    session.flush()
    outcome = CrawlOutcome(run=run)

    agreed = load_agreed(fetcher.settings.agreed_services_csv).get(service.slug)
    for url in service.policy_urls:
        if agreed is None or not agreed.url_allowed(url):
            _log(run, f"skip {url}: not on the agreed list")
            outcome.skipped.append(url)
            continue
        try:
            result = fetcher.fetch(url)
        except FetchError as exc:
            reason = str(exc).removeprefix(f"{url}: ")  # the fetcher's message may already name the URL
            _log(run, f"skip {url}: {reason}")
            outcome.skipped.append(url)
            continue
        if agreed is not None and not agreed.url_allowed(result.final_url):
            _log(run, f"skip {url}: redirected off the service's own domain to {result.final_url}")
            outcome.skipped.append(url)
            continue
        text = normalise_html(result.html)
        if len(text.split()) < MIN_POLICY_WORDS:
            _log(run, f"skip {url}: only {len(text.split())} words after normalisation (rendered with {result.rendered_with})")
            outcome.skipped.append(url)
            continue
        version = save_if_new(session, service, url, text, run, reprocess_rejected=(trigger == "manual"))
        how = "browser" if result.rendered_with == "headless" else "http"
        if version is None:
            _log(run, f"{url}: unchanged ({len(text.split())} words, fetched over {how})")
            outcome.unchanged.append(url)
        else:
            _log(run, f"{url}: new version v{version.version_no} ({version.doc_hash[:12]}, {len(text.split())} words, fetched over {how})")
            outcome.new_versions.append(version)

    run.ended_at = utcnow()
    if outcome.skipped and not (outcome.new_versions or outcome.unchanged):
        run.outcome = "failed"
    elif outcome.skipped:
        run.outcome = "partial"
    else:
        run.outcome = "ok"
    session.flush()
    return outcome


def capture_snapshot(session: Session, service: Service, source_url: str, content: str) -> PolicyVersion | None:
    """Manual snapshot upload by an operator (for pages the crawler cannot fetch)."""
    agreed = load_agreed().get(service.slug)
    if agreed is None or not agreed.url_allowed(source_url):
        raise ValueError(f"{source_url} is not a policy URL published by {service.name}")
    text = normalise_any(content)
    if len(text.split()) < MIN_POLICY_WORDS:
        raise ValueError("The uploaded snapshot contains too little text to be a policy.")
    run = CrawlRun(service_id=service.id, trigger="snapshot", started_at=utcnow())
    session.add(run)
    session.flush()
    version = save_if_new(session, service, source_url, text, run, reprocess_rejected=True)
    run.ended_at = utcnow()
    run.outcome = "ok"
    _log(run, f"snapshot for {source_url}: " + ("unchanged" if version is None else f"new version v{version.version_no}"))
    session.flush()
    return version


def crawl_all(session: Session, fetcher: Fetcher, trigger: str = "scheduled") -> list[CrawlOutcome]:
    outcomes = []
    for service in session.scalars(select(Service).where(Service.active.is_(True)).order_by(Service.id)):
        outcomes.append(crawl_service(session, service, fetcher, trigger))
    return outcomes
