"""GraphRAG retrieval: question -> ontology concepts -> version pair -> change records and clauses (SPARQL)."""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from datetime import date

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..graph.changes import ChangeItem, compute_changes
from ..graph.namespaces import iris
from ..graph.ontology import get_ontology
from ..graph.store import GraphStore
from ..models import PUBLIC_STATES, PolicyVersion, Service

# function words ignored when matching concept labels against a question
FUNCTION_WORDS = {
    "a", "an", "the", "my", "your", "our", "their", "of", "to", "for", "and", "or", "in", "on", "with", "about",
    "i", "me", "is", "are", "be", "how", "what", "from", "by", "at", "it", "its", "we", "you", "they",
}

MONTHS = {m: i for i, m in enumerate(
    ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"], start=1)}


def _stem(word: str) -> str:
    w = word.lower().strip("'’")
    for suffix in ("ies", "es", "s"):
        if len(w) > 4 and w.endswith(suffix):
            if suffix == "ies":
                return w[:-3] + "y"
            if suffix == "es" and w.endswith(("sses", "shes", "ches", "xes")):
                return w[:-2]
            if suffix == "s" and not w.endswith("ss"):
                return w[:-1]
    return w


def _tokens(text: str) -> list[str]:
    return [_stem(t) for t in re.findall(r"[a-zA-Z0-9]+", text.lower())]


def match_concepts(question: str) -> list[str]:
    """Concepts whose label or alt label occurs in the question (all content words present)."""
    q = set(_tokens(question))
    hits: list[str] = []
    for concept in get_ontology().active():
        for label in [concept.label, *concept.alt_labels]:
            words = [t for t in _tokens(label) if t not in FUNCTION_WORDS]
            if words and all(w in q for w in words):
                hits.append(concept.id)
                break
    # drop a concept when a more specific (narrower) concept also matched
    onto = get_ontology()
    specific = []
    for cid in hits:
        if not any(other != cid and cid in _ancestors(other, onto) for other in hits):
            specific.append(cid)
    return specific


def _ancestors(cid: str, onto) -> set[str]:
    out = set()
    cur = onto.get(cid)
    while cur and cur.broader:
        out.add(cur.broader)
        cur = onto.get(cur.broader)
    return out


def parse_since(question: str, today: date | None = None) -> tuple[date | None, int | None]:
    """Find "since September", "since 2026-09-01", "since 1 Sept 2026" or "since v6" in a question."""
    today = today or date.today()
    text = question.lower()
    m = re.search(r"since\s+(?:version\s*|v)(\d+)\b", text)
    if m:
        return None, int(m.group(1))
    m = re.search(r"since\s+(\d{4})-(\d{2})-(\d{2})", text)
    if m:
        return date(int(m.group(1)), int(m.group(2)), int(m.group(3))), None
    m = re.search(r"since\s+(?:(\d{1,2})\s+)?(" + "|".join(MONTHS) + r"|" + "|".join(k[:3] for k in MONTHS) + r")[a-z]*\.?(?:\s+(\d{4}))?", text)
    if m:
        month_key = next(k for k in MONTHS if k.startswith(m.group(2)[:3]))
        month = MONTHS[month_key]
        day = int(m.group(1)) if m.group(1) else 1
        year = int(m.group(3)) if m.group(3) else (today.year if (month, day) <= (today.month, today.day) else today.year - 1)
        return date(year, month, day), None
    m = re.search(r"since\s+(\d{4})\b", text)
    if m:
        return date(int(m.group(1)), 1, 1), None
    return None, None


@dataclass
class VersionPair:
    source_url: str
    old: PolicyVersion
    new: PolicyVersion
    note: str = ""


@dataclass
class Retrieval:
    service: Service
    concepts: list[str]
    pairs: list[VersionPair] = field(default_factory=list)
    items: list[ChangeItem] = field(default_factory=list)
    since: date | None = None
    since_version: int | None = None


def select_pairs(session: Session, service: Service, since: date | None, since_version: int | None) -> list[VersionPair]:
    versions = list(
        session.scalars(
            select(PolicyVersion)
            .where(PolicyVersion.service_id == service.id, PolicyVersion.status.in_([s.value for s in PUBLIC_STATES]))
            .order_by(PolicyVersion.version_no)
        )
    )
    by_doc: dict[str, list[PolicyVersion]] = {}
    for v in versions:
        by_doc.setdefault(v.source_url, []).append(v)

    # Change records exist per adjacent pair of published versions, so a range is walked pair by pair:
    # every change is reported by the version that made it (its own clause id, date and anchor), not
    # by the newest version that still contains the clause.
    pairs = []
    for url, docs in by_doc.items():
        baseline, note = None, ""
        if since_version is not None:
            baseline = next((v for v in docs if v.version_no == since_version), None)
            if baseline is None:
                earlier = [v for v in docs if v.version_no < since_version]
                baseline = earlier[-1] if earlier else None
        elif since is not None:
            earlier = [v for v in docs if v.captured_at.date() <= since]
            if earlier:
                baseline = earlier[-1]
            elif len(docs) > 1:
                baseline = docs[0]
                note = f"tracking of this document started on {docs[0].captured_at.date().isoformat()}, after the requested date"
        elif len(docs) > 1:
            baseline = docs[0]  # no date: the whole published history of the document
        if baseline is None:
            continue
        start = docs.index(baseline)
        for i in range(start, len(docs) - 1):
            pairs.append(VersionPair(url, docs[i], docs[i + 1], note if i == start else ""))
    return pairs


def retrieve(
    session: Session,
    store: GraphStore,
    service: Service,
    question: str,
    since: date | None = None,
    today: date | None = None,
) -> Retrieval:
    parsed_since, since_version = parse_since(question, today)
    since = since or parsed_since
    concepts = match_concepts(question)
    result = Retrieval(service=service, concepts=concepts, since=since, since_version=since_version)
    result.pairs = select_pairs(session, service, since, since_version)

    onto = get_ontology()
    wanted: set[str] | None = None
    if concepts:
        wanted = set()
        for c in concepts:
            wanted |= onto.descendants(c)

    for pair in result.pairs:
        graph = store.union(
            iris.version_graph(service.slug, pair.old.version_no),
            iris.version_graph(service.slug, pair.new.version_no),
        )
        items = compute_changes(graph, service.slug, pair.old.version_no, pair.new.version_no)
        if wanted is not None:
            items = [i for i in items if i.concept in wanted]
        result.items.extend(items)
    return result
