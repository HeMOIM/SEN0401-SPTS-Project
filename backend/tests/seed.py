"""Seed data used by the tests and the demo (fictional services on the test agreed list)."""

from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy.orm import Session

from clausetrail.crawler.normalise import normalise_text, sha256_hex
from clausetrail.graph.store import GraphStore
from clausetrail.models import CrawlRun, PolicyVersion, Service
from clausetrail.pipeline.process import process_version
from clausetrail.registry import add_service

FILLER_TEMPLATES = [
    "We use cookies on our website to remember your preferences (section {i}).",
    "Our service providers host the app for us under contract (section {i}).",
    "We use information about your device to fix crashes (section {i}).",
    "We use usage statistics to improve the app (section {i}).",
    "You can change your notification settings at any time (section {i}).",
    "We use security checks to stop fraud on your account (section {i}).",
    "You can delete your account from the profile page (section {i}).",
    "You can ask for a copy of your data by writing to us (section {i}).",
]


def fillers(n: int = 40) -> list[str]:
    return [FILLER_TEMPLATES[(i - 1) % len(FILLER_TEMPLATES)].format(i=i) for i in range(1, n + 1)]


LOCATION_CLAUSE = "We share your approximate location with our advertising partners to show you more relevant ads."
PHONE_CLAUSE = "We use your phone number to help your friends find you."
EMAIL_AFFILIATES = "We share your email address with our affiliates in the corporate group."
AGE_CLAUSE = "We collect your date of birth to confirm your age."


def chatterbox_texts() -> dict[int, str]:
    base = fillers(40)
    v4 = base + ["We keep your messages for 30 days.", EMAIL_AFFILIATES]
    v5 = base + ["We keep your messages for 90 days.", EMAIL_AFFILIATES]
    v6 = base + ["We keep your messages for 90 days.", EMAIL_AFFILIATES, AGE_CLAUSE]
    v7 = base + [LOCATION_CLAUSE, "We keep your messages for 180 days.", EMAIL_AFFILIATES, AGE_CLAUSE, PHONE_CLAUSE]
    head = ["ChatterBox Privacy Policy", "This policy explains what we do with your information."]
    return {no: "\n".join(head + lines) for no, lines in {4: v4, 5: v5, 6: v6, 7: v7}.items()}


CHATTERBOX_DATES = {
    4: datetime(2026, 5, 2, 3, 0, tzinfo=timezone.utc),
    5: datetime(2026, 6, 14, 3, 0, tzinfo=timezone.utc),
    6: datetime(2026, 8, 10, 3, 0, tzinfo=timezone.utc),
    7: datetime(2026, 10, 5, 3, 0, tzinfo=timezone.utc),
}


def quickbite_texts() -> dict[int, str]:
    base = fillers(12)
    v1 = base + ["We use your payment details to process your orders."]
    v2 = base + ["We use your precise location to deliver your order.", "We use your payment details and credit card number to process your orders and refunds."]
    return {1: "\n".join(["QuickBite Privacy Notice"] + v1), 2: "\n".join(["QuickBite Privacy Notice"] + v2)}


def streamly_texts() -> dict[int, str]:
    base = ["We use information about your device to fix playback errors."]
    v1 = base + [
        "We collect your date of birth.",
        "We retain logs for 30 days.",
        "Third parties can see your public playlists.",
    ]
    v2 = base + [
        "We share viewing records with law enforcement when we receive a valid order.",
        "We retain logs for 60 days.",
        "We use cookies to remember you.",
    ]
    return {1: "\n".join(["Streamly Privacy"] + v1), 2: "\n".join(["Streamly Privacy"] + v2)}


def insert_version(session: Session, service: Service, version_no: int, text: str, captured_at: datetime, url: str | None = None) -> PolicyVersion:
    run = CrawlRun(service_id=service.id, trigger="snapshot", started_at=captured_at, ended_at=captured_at, outcome="ok")
    session.add(run)
    session.flush()
    text = normalise_text(text)
    v = PolicyVersion(
        service_id=service.id,
        version_no=version_no,
        source_url=url or service.policy_urls[0],
        captured_at=captured_at,
        text=text,
        doc_hash=sha256_hex(text),
        crawl_run_id=run.id,
    )
    session.add(v)
    session.flush()
    return v


def seed_service(session: Session, store: GraphStore, llm, slug: str, texts: dict[int, str], dates: dict[int, datetime] | None = None, chain=None) -> Service:
    from clausetrail.chain.anchor import anchor_version

    service = add_service(session, slug)
    for no in sorted(texts):
        captured = (dates or {}).get(no) or datetime(2026, no, 1, 3, 0, tzinfo=timezone.utc)
        v = insert_version(session, service, no, texts[no], captured)
        process_version(session, v, llm, store)
        if chain is not None and v.status == "published":
            anchor_version(session, v, chain, store)
    session.flush()
    return service
