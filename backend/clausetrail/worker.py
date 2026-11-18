"""Scheduled worker: daily crawl -> clause pipeline -> anchoring, plus housekeeping.

Run with: python -m clausetrail.worker
"""

from __future__ import annotations

import logging

from apscheduler.schedulers.blocking import BlockingScheduler
from apscheduler.triggers.cron import CronTrigger
from apscheduler.triggers.interval import IntervalTrigger

from .config import get_settings
from .crawler.capture import crawl_all
from .crawler.fetch import Fetcher
from .db import init_db, session_scope
from .graph.store import get_store

log = logging.getLogger("clausetrail.worker")


def _llm():
    from .api.deps import llm_dep

    return llm_dep(get_settings())


def _chain():
    from .chain.anchor import AnchorError, Web3ChainClient

    try:
        return Web3ChainClient()
    except AnchorError as exc:
        log.warning("anchoring disabled: %s", exc)
        return None


def run_pipeline() -> None:
    from .pipeline.process import process_pending

    if get_settings().pipeline_paused:
        log.info("pipeline paused (PIPELINE_PAUSED); captured versions wait")
        return
    llm = _llm()
    if llm is None:
        log.warning("LLM_API_KEY is not set; captured versions wait for extraction")
        return
    with session_scope() as session:
        done = process_pending(session, llm, get_store())
        if done:
            log.info("pipeline processed %d version(s): %s", len(done), ", ".join(f"{v.service.slug} v{v.version_no}={v.status}" for v in done))


def run_anchoring_job() -> None:
    from .chain.anchor import run_anchoring

    chain = _chain()
    if chain is None:
        return
    with session_scope() as session:
        done = run_anchoring(session, chain, get_store())
        for v in done:
            log.info("%s v%s -> %s %s", v.service.slug, v.version_no, v.status, v.anchor_tx or v.anchor_error)


def daily_crawl() -> None:
    with session_scope() as session:
        for outcome in crawl_all(session, Fetcher(), trigger="scheduled"):
            log.info("crawl run %s: %s", outcome.run.id, outcome.run.outcome)
    run_pipeline()
    run_anchoring_job()


def housekeeping() -> None:
    from .qa.answer import purge_old_questions

    with session_scope() as session:
        n = purge_old_questions(session)
        if n:
            log.info("deleted %d question(s) past the retention period", n)


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    settings = get_settings()
    init_db()
    scheduler = BlockingScheduler(timezone="UTC")
    scheduler.add_job(daily_crawl, CronTrigger(hour=settings.crawl_hour_utc, minute=0), id="daily-crawl", max_instances=1, coalesce=True)
    # versions captured by manual re-crawls/snapshots and versions published by operators
    scheduler.add_job(run_pipeline, IntervalTrigger(minutes=5), id="pipeline", max_instances=1, coalesce=True)
    scheduler.add_job(run_anchoring_job, IntervalTrigger(minutes=2), id="anchoring", max_instances=1, coalesce=True)
    scheduler.add_job(housekeeping, CronTrigger(hour=4, minute=30), id="housekeeping", max_instances=1, coalesce=True)
    log.info("worker started: daily crawl at %02d:00 UTC, anchoring every 2 minutes", settings.crawl_hour_utc)
    scheduler.start()


if __name__ == "__main__":
    main()
