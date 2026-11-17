"""Grounded answers: retrieved change records -> LLM draft -> citation check -> answer + evidence."""

from __future__ import annotations

import json
import logging
import time
from dataclasses import dataclass, field
from datetime import date, timedelta

from sqlalchemy import delete
from sqlalchemy.orm import Session

from ..config import Settings, get_settings
from ..graph.changes import ChangeItem
from ..graph.ontology import get_ontology
from ..graph.store import GraphStore
from ..models import iso, PolicyVersion, Question, Service, utcnow
from ..pipeline.llm import LLM, LLMError, load_prompt
from .citations import NO_SUPPORTED_CHANGE, CitationReport, check_answer
from .retrieve import Retrieval, retrieve

log = logging.getLogger(__name__)

DISCLAIMER = (
    "ClauseTrail reports what a service's published terms say and how they changed. "
    "It is not legal advice and does not say whether any practice is lawful."
)
MAX_CHANGES_IN_PROMPT = 30
MAX_CLAUSE_CHARS = 900


@dataclass
class ChangeGroup:
    """One clause-level change (an added, removed or modified clause) with all its concepts."""

    change_type: str
    old: dict | None
    new: dict | None
    concepts: list[dict] = field(default_factory=list)

    @property
    def ids(self) -> list[str]:
        return [c["id"] for c in (self.old, self.new) if c]

    def as_dict(self) -> dict:
        return {"changeType": self.change_type, "oldClause": self.old, "newClause": self.new, "concepts": self.concepts, "citation": ", ".join(self.ids)}


@dataclass
class AnswerResult:
    question_id: int | None
    service: str
    question: str
    answer: str
    supported: bool
    sentences: list[dict]
    changes: list[ChangeGroup]
    versions: list[dict]
    concepts: list[str]
    generated_by: str
    latency_ms: int
    disclaimer: str = DISCLAIMER

    def as_dict(self) -> dict:
        onto = get_ontology()
        return {
            "questionId": self.question_id,
            "service": self.service,
            "question": self.question,
            "answer": self.answer,
            "supported": self.supported,
            "sentences": self.sentences,
            "changes": [c.as_dict() for c in self.changes],
            "versions": self.versions,
            "matchedConcepts": [{"id": c, "label": onto.label(c)} for c in self.concepts],
            "generatedBy": self.generated_by,
            "latencyMs": self.latency_ms,
            "disclaimer": self.disclaimer,
        }


def group_changes(items: list[ChangeItem]) -> list[ChangeGroup]:
    onto = get_ontology()
    groups: dict[tuple, ChangeGroup] = {}
    for item in items:
        key = (item.change_type, item.old.iri if item.old else None, item.new.iri if item.new else None)
        g = groups.get(key)
        if g is None:
            g = groups[key] = ChangeGroup(item.change_type, item.old.as_dict() if item.old else None, item.new.as_dict() if item.new else None)
        c = onto.get(item.concept)
        top = onto.get(onto.top_of(item.concept))
        entry = {"id": item.concept, "label": c.label if c else item.concept, "kind": c.kind if c else "", "category": top.label if top else ""}
        if entry not in g.concepts:
            g.concepts.append(entry)
    order = {"added": 0, "modified": 1, "removed": 2}
    return sorted(groups.values(), key=lambda g: (order[g.change_type], (g.new or g.old)["versionNo"], (g.new or g.old)["position"]))


def _version_info(v: PolicyVersion, settings: Settings) -> dict:
    return {
        "versionNo": v.version_no,
        "sourceUrl": v.source_url,
        "capturedAt": iso(v.captured_at),
        "docHash": v.doc_hash,
        "status": v.status,
        "anchorTx": v.anchor_tx,
        "anchorUrl": f"{settings.etherscan_base_url.rstrip('/')}/tx/{v.anchor_tx}" if v.anchor_tx else None,
        "blockTime": iso(v.anchor_block_time),
    }


def _prompt_payload(question: str, groups: list[ChangeGroup]) -> str:
    def clip(text: str) -> str:
        return text if len(text) <= MAX_CLAUSE_CHARS else text[:MAX_CLAUSE_CHARS] + " ..."

    changes = []
    for g in groups[:MAX_CHANGES_IN_PROMPT]:
        entry = {"type": g.change_type, "concepts": [c["label"] for c in g.concepts]}
        if g.old:
            entry["oldClause"] = {"id": g.old["id"], "text": clip(g.old["text"])}
        if g.new:
            entry["newClause"] = {"id": g.new["id"], "text": clip(g.new["text"])}
        changes.append(entry)
    return json.dumps({"question": question, "changes": changes}, ensure_ascii=False, indent=1)


def extractive_answer(groups: list[ChangeGroup]) -> str:
    """Grounded fallback when the LLM is unavailable or too slow: quote the clauses themselves."""
    sentences = []
    for g in groups[:MAX_CHANGES_IN_PROMPT]:
        topics = ", ".join(c["label"].lower() for c in g.concepts[:3])
        if g.change_type == "added":
            sentences.append(f"Added in version {g.new['versionNo']} ({topics}): \u201c{g.new['text']}\u201d [{g.new['id']}].")
        elif g.change_type == "removed":
            sentences.append(f"Removed after version {g.old['versionNo']} ({topics}): \u201c{g.old['text']}\u201d [{g.old['id']}].")
        else:
            sentences.append(f"Reworded in version {g.new['versionNo']} ({topics}): now \u201c{g.new['text']}\u201d [{g.old['id']}, {g.new['id']}].")
    return "\n".join(sentences)


def answer_question(
    session: Session,
    store: GraphStore,
    service: Service,
    question: str,
    llm: LLM | None,
    since: date | None = None,
    settings: Settings | None = None,
    persist: bool = True,
    today: date | None = None,
) -> AnswerResult:
    settings = settings or get_settings()
    started = time.perf_counter()
    retrieval: Retrieval = retrieve(session, store, service, question, since, today)
    groups = group_changes(retrieval.items)
    allowed = {i for g in groups for i in g.ids}

    draft, generated_by = "", "none"
    report = CitationReport()
    if groups:
        if llm is not None:
            try:
                data = llm.complete_json(
                    "answer",
                    load_prompt("answer"),
                    _prompt_payload(question, groups),
                    session=session,
                    timeout=settings.qa_llm_timeout_s,
                )
                draft = str(data.get("answer", "")).strip()
                generated_by = "llm"
            except LLMError as exc:
                log.warning("answer LLM unavailable, using extractive answer: %s", exc)
        if not draft:
            draft = extractive_answer(groups)
            generated_by = "extractive"
        if draft.strip().rstrip(".") != NO_SUPPORTED_CHANGE:
            report = check_answer(draft, allowed)

    supported = report.supported
    final = draft if supported else NO_SUPPORTED_CHANGE
    shown_groups = [g for g in groups if set(g.ids) & set(report.cited)] if supported else []

    versions = []
    for pair in retrieval.pairs:
        for v in (pair.old, pair.new):
            info = _version_info(v, settings)
            if info not in versions:
                versions.append(info)

    latency = int((time.perf_counter() - started) * 1000)
    qid = None
    if persist:
        q = Question(
            service_id=service.id,
            text=question,
            since_date=retrieval.since,
            asked_at=utcnow(),
            from_version_no=min((p.old.version_no for p in retrieval.pairs), default=None),
            to_version_no=max((p.new.version_no for p in retrieval.pairs), default=None),
            draft_text=draft,
            answer_text=final,
            supported=supported,
            cited_clauses=report.cited if supported else [],
            generated_by=generated_by,
            latency_ms=latency,
        )
        session.add(q)
        session.flush()
        qid = q.id

    return AnswerResult(
        question_id=qid,
        service=service.slug,
        question=question,
        answer=final,
        supported=supported,
        sentences=[{"text": s.text, "citations": s.citations} for s in report.sentences] if supported else [],
        changes=shown_groups,
        versions=versions,
        concepts=retrieval.concepts,
        generated_by=generated_by,
        latency_ms=latency,
    )


def purge_old_questions(session: Session, settings: Settings | None = None) -> int:
    """Questions are retired after QUESTION_RETENTION_DAYS (no user identifiers are ever stored)."""
    settings = settings or get_settings()
    cutoff = utcnow() - timedelta(days=settings.question_retention_days)
    result = session.execute(delete(Question).where(Question.asked_at < cutoff))
    return result.rowcount or 0
