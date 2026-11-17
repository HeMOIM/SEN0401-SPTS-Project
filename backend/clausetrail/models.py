"""Relational model (PostgreSQL): raw policy text, crawl metadata and operational state.

The semantic layer (clauses, concepts, change records, anchors) is published to
the RDF graph store; the tables below keep the raw text, the review queue and the
pipeline/anchoring state machine.
"""

from __future__ import annotations

import enum
from datetime import date, datetime, timezone

from sqlalchemy import (
    JSON,
    Boolean,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .db import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def iso(value: datetime | None) -> str | None:
    """ISO-8601 in UTC with a Z suffix (SQLite returns naive datetimes that are UTC)."""
    if value is None:
        return None
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")


class VersionState(str, enum.Enum):
    """Policy-version state machine (proposal, Security - state machine diagram)."""

    CAPTURED = "captured"
    EXTRACTED = "extracted"
    INVALID = "invalid"
    REJECTED = "rejected"
    VALIDATED = "validated"
    IN_REVIEW = "in_review"
    APPROVED = "approved"
    PUBLISHED = "published"
    ANCHORING = "anchoring"
    ANCHORED = "anchored"
    ANCHOR_PENDING = "anchor_pending"


ALLOWED_TRANSITIONS: dict[VersionState, set[VersionState]] = {
    VersionState.CAPTURED: {VersionState.EXTRACTED},
    VersionState.EXTRACTED: {VersionState.VALIDATED, VersionState.INVALID},
    VersionState.INVALID: {VersionState.EXTRACTED, VersionState.REJECTED},
    VersionState.VALIDATED: {VersionState.IN_REVIEW, VersionState.PUBLISHED},
    VersionState.IN_REVIEW: {VersionState.APPROVED, VersionState.REJECTED},
    VersionState.APPROVED: {VersionState.PUBLISHED},
    VersionState.PUBLISHED: {VersionState.ANCHORING},
    VersionState.ANCHORING: {VersionState.ANCHORED, VersionState.ANCHOR_PENDING},
    VersionState.ANCHOR_PENDING: {VersionState.ANCHORING},
    VersionState.REJECTED: set(),
    VersionState.ANCHORED: set(),  # final: no transition edits text or hash
}

PUBLIC_STATES = {
    VersionState.PUBLISHED,
    VersionState.ANCHORING,
    VersionState.ANCHORED,
    VersionState.ANCHOR_PENDING,
}


class IllegalTransition(Exception):
    pass


class Service(Base):
    __tablename__ = "services"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)  # service_id from services_agreed.csv
    slug: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(200))
    category: Mapped[str] = mapped_column(String(100), default="")
    policy_urls: Mapped[list] = mapped_column(JSON, default=list)
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    retired_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    versions: Mapped[list["PolicyVersion"]] = relationship(back_populates="service", order_by="PolicyVersion.version_no")


class CrawlRun(Base):
    __tablename__ = "crawl_runs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    service_id: Mapped[int] = mapped_column(ForeignKey("services.id"))
    trigger: Mapped[str] = mapped_column(String(20), default="scheduled")  # scheduled | manual | snapshot
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    ended_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    outcome: Mapped[str] = mapped_column(String(20), default="running")  # running | ok | failed | partial
    log: Mapped[str] = mapped_column(Text, default="")


class PolicyVersion(Base):
    __tablename__ = "policy_versions"
    __table_args__ = (UniqueConstraint("service_id", "version_no", name="uq_service_version"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    service_id: Mapped[int] = mapped_column(ForeignKey("services.id"), index=True)
    version_no: Mapped[int] = mapped_column(Integer)
    source_url: Mapped[str] = mapped_column(String(1000))
    captured_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)
    text: Mapped[str] = mapped_column(Text)
    doc_hash: Mapped[str] = mapped_column(String(64), index=True)
    status: Mapped[str] = mapped_column(String(20), default=VersionState.CAPTURED.value, index=True)
    crawl_run_id: Mapped[int | None] = mapped_column(ForeignKey("crawl_runs.id"), nullable=True)
    extraction_attempts: Mapped[int] = mapped_column(Integer, default=0)
    rejection_reason: Mapped[str] = mapped_column(Text, default="")
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    clause_root: Mapped[str | None] = mapped_column(String(64), nullable=True)
    anchor_tx: Mapped[str | None] = mapped_column(String(66), nullable=True)
    anchor_block_time: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    anchor_attempts: Mapped[int] = mapped_column(Integer, default=0)
    anchor_error: Mapped[str] = mapped_column(Text, default="")

    service: Mapped[Service] = relationship(back_populates="versions")
    clauses: Mapped[list["Clause"]] = relationship(back_populates="version", order_by="Clause.position")

    @property
    def state(self) -> VersionState:
        return VersionState(self.status)

    def transition(self, new: VersionState) -> None:
        if new not in ALLOWED_TRANSITIONS[self.state]:
            raise IllegalTransition(f"version {self.id}: {self.state.value} -> {new.value} is not allowed")
        self.status = new.value

    @property
    def is_public(self) -> bool:
        return self.state in PUBLIC_STATES


class ExtractionRun(Base):
    __tablename__ = "extraction_runs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    version_id: Mapped[int] = mapped_column(ForeignKey("policy_versions.id"), index=True)
    attempt: Mapped[int] = mapped_column(Integer, default=1)
    model_name: Mapped[str] = mapped_column(String(200))
    prompt_version: Mapped[str] = mapped_column(String(40))
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    ended_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    outcome: Mapped[str] = mapped_column(String(20), default="running")  # valid | invalid | error
    report: Mapped[str] = mapped_column(Text, default="")


class Clause(Base):
    __tablename__ = "clauses"
    __table_args__ = (UniqueConstraint("version_id", "position", name="uq_version_position"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    version_id: Mapped[int] = mapped_column(ForeignKey("policy_versions.id"), index=True)
    extraction_run_id: Mapped[int] = mapped_column(ForeignKey("extraction_runs.id"))
    position: Mapped[int] = mapped_column(Integer)
    text: Mapped[str] = mapped_column(Text)
    clause_hash: Mapped[str] = mapped_column(String(64))
    span_start: Mapped[int] = mapped_column(Integer)
    span_end: Mapped[int] = mapped_column(Integer)
    confidence: Mapped[float] = mapped_column(Float)
    concepts: Mapped[list] = mapped_column(JSON, default=list)  # concept local names, e.g. ["ApproximateLocation"]
    proposed_concepts: Mapped[list] = mapped_column(JSON, default=list)  # what the LLM proposed
    review_status: Mapped[str] = mapped_column(String(20), default="auto")  # auto | pending | approved | corrected | rejected
    reviewed_by: Mapped[int | None] = mapped_column(ForeignKey("operators.id"), nullable=True)
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    version: Mapped[PolicyVersion] = relationship(back_populates="clauses")

    @property
    def clause_id(self) -> str:
        return f"v{self.version.version_no}-c{self.position}"

    @property
    def reviewed(self) -> bool:
        return self.review_status in {"approved", "corrected"}

    @property
    def is_published_part(self) -> bool:
        return self.review_status != "rejected"


class Operator(Base):
    __tablename__ = "operators"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    name: Mapped[str] = mapped_column(String(200))
    role: Mapped[str] = mapped_column(String(50), default="operator")
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Question(Base):
    __tablename__ = "questions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    service_id: Mapped[int] = mapped_column(ForeignKey("services.id"), index=True)
    text: Mapped[str] = mapped_column(Text)
    since_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    asked_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)
    from_version_no: Mapped[int | None] = mapped_column(Integer, nullable=True)
    to_version_no: Mapped[int | None] = mapped_column(Integer, nullable=True)
    draft_text: Mapped[str] = mapped_column(Text, default="")  # LLM draft before the citation check
    answer_text: Mapped[str] = mapped_column(Text, default="")
    supported: Mapped[bool] = mapped_column(Boolean, default=False)
    cited_clauses: Mapped[list] = mapped_column(JSON, default=list)
    generated_by: Mapped[str] = mapped_column(String(40), default="")
    latency_ms: Mapped[int] = mapped_column(Integer, default=0)


class LLMCache(Base):
    __tablename__ = "llm_cache"

    key: Mapped[str] = mapped_column(String(64), primary_key=True)
    model: Mapped[str] = mapped_column(String(200))
    stage: Mapped[str] = mapped_column(String(40))
    prompt_version: Mapped[str] = mapped_column(String(40))
    response: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
