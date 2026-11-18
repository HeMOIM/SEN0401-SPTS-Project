"""LLM segmentation of a policy version into clauses and classification against the ontology."""

from __future__ import annotations

import json
from dataclasses import dataclass, field
from difflib import SequenceMatcher

from sqlalchemy.orm import Session

from ..crawler.normalise import sha256_hex
from ..graph.ontology import get_ontology
from .llm import LLM, LLMError, load_prompt

CHUNK_CHARS = 6000
CLASSIFY_BATCH = 20

_QUOTES = str.maketrans({
    "\u2018": "'", "\u2019": "'", "\u201c": '"', "\u201d": '"',
    "\u2010": "-", "\u2011": "-", "\u2012": "-", "\u2013": "-", "\u2014": "-", "\u2212": "-",
    "\u00a0": " ", "\u202f": " ",
})
FUZZY_MIN_RATIO = 0.9  # a model copy this close to the document is the document's sentence


@dataclass
class ClauseDraft:
    text: str
    span_start: int
    span_end: int
    concepts: list[str] = field(default_factory=list)
    confidence: float = 0.0
    position: int = 0

    @property
    def clause_hash(self) -> str:
        return sha256_hex(self.text)


@dataclass
class ExtractionResult:
    clauses: list[ClauseDraft]
    unlocated: list[str] = field(default_factory=list)  # LLM text not found verbatim in the document
    dropped_irrelevant: int = 0


def chunk_text(text: str, max_chars: int = CHUNK_CHARS) -> list[tuple[int, str]]:
    """Split on line boundaries into chunks of at most ``max_chars``; returns (offset, chunk)."""
    chunks: list[tuple[int, str]] = []
    start = 0
    current_start = 0
    current: list[str] = []
    size = 0
    for line in text.split("\n"):
        line_len = len(line) + 1
        if current and size + line_len > max_chars:
            chunks.append((current_start, "\n".join(current)))
            current, size, current_start = [], 0, start
        current.append(line)
        size += line_len
        start += line_len
    if current:
        chunks.append((current_start, "\n".join(current)))
    return chunks


def _normalise_with_map(text: str, fold_case: bool = False) -> tuple[str, list[int]]:
    """Lower-noise copy of ``text`` (quotes/dashes unified, whitespace collapsed) and an index map back."""
    out: list[str] = []
    index: list[int] = []
    prev_space = False
    for i, ch in enumerate(text.translate(_QUOTES)):
        if ch == "\u00ad":  # soft hyphen is invisible
            continue
        if fold_case and len(ch.lower()) == 1:
            ch = ch.lower()
        if ch.isspace():
            if prev_space:
                continue
            ch, prev_space = " ", True
        else:
            prev_space = False
        out.append(ch)
        index.append(i)
    return "".join(out), index


def locate(clause: str, document: str, start_at: int = 0) -> tuple[int, int] | None:
    """Find ``clause`` in ``document`` (exact first, then quote/whitespace-insensitive)."""
    clause = clause.strip()
    if not clause:
        return None
    pos = document.find(clause, start_at)
    if pos == -1:
        pos = document.find(clause)
    if pos != -1:
        return pos, pos + len(clause)
    norm_doc, index = _normalise_with_map(document, fold_case=True)
    norm_clause = _normalise_with_map(clause, fold_case=True)[0].strip()
    if not norm_clause or not norm_doc:
        return None
    pos = norm_doc.find(norm_clause)
    if pos != -1:
        end = pos + len(norm_clause) - 1
        return index[pos], index[end] + 1
    span = _fuzzy_span(norm_clause, norm_doc)
    if span is None:
        return None
    return index[span[0]], index[span[1] - 1] + 1


def _fuzzy_span(clause: str, doc: str) -> tuple[int, int] | None:
    """Where the document says (almost) the same sentence the model copied with small slips.

    Anchors on the longest shared run of characters, takes a window of the clause's length around it,
    snaps it to word boundaries and accepts it only if it is at least FUZZY_MIN_RATIO similar.
    """
    matcher = SequenceMatcher(None, doc, clause, autojunk=False)
    m = matcher.find_longest_match(0, len(doc), 0, len(clause))
    if m.size < min(20, len(clause)):
        return None
    best: tuple[float, int, int] | None = None
    for slack in (0, 3, 8):
        start = max(0, m.a - m.b - slack)
        end = min(len(doc), m.a - m.b + len(clause) + slack)
        while start > 0 and not doc[start - 1].isspace() and m.a - start < len(clause) + 40:
            start -= 1  # do not start mid-word
        while end < len(doc) and not doc[end - 1].isspace() and doc[end - 1] not in ".;:!?" and end - m.a < len(clause) + 40:
            end += 1  # do not stop mid-word
        lead = len(doc[start:end]) - len(doc[start:end].lstrip())
        window = doc[start:end].strip()
        candidates = [window]
        if clause[-1] in ".;:!?" and clause[-1] in window:
            candidates.append(window[: window.rindex(clause[-1]) + 1])  # stop where the sentence stops
        for cand in candidates:
            ratio = SequenceMatcher(None, cand, clause, autojunk=False).ratio()
            if best is None or ratio > best[0]:
                best = (ratio, start + lead, start + lead + len(cand))
    if best is None or best[0] < FUZZY_MIN_RATIO:
        return None
    return best[1], best[2]


def segment(text: str, llm: LLM, session: Session | None, use_cache: bool, cache_tag: str = "") -> tuple[list[ClauseDraft], list[str]]:
    system = load_prompt("segment")
    drafts: list[ClauseDraft] = []
    unlocated: list[str] = []
    for offset, chunk in chunk_text(text):
        data = llm.complete_json("segment", system, chunk, session=session, use_cache=use_cache, cache_tag=cache_tag)
        raw = data.get("clauses")
        if not isinstance(raw, list):
            raise LLMError("segmentation output has no 'clauses' list")
        cursor = 0
        for item in raw:
            clause_text = item if isinstance(item, str) else (item.get("text") if isinstance(item, dict) else None)
            if not isinstance(clause_text, str) or not clause_text.strip():
                continue
            span = locate(clause_text, chunk, cursor)
            if span is None:
                unlocated.append(clause_text.strip())
                drafts.append(ClauseDraft(text=clause_text.strip(), span_start=-1, span_end=-1))
                continue
            s, e = span
            cursor = e
            # store the document's own wording, not the model's copy of it
            drafts.append(ClauseDraft(text=chunk[s:e], span_start=offset + s, span_end=offset + e))
    return drafts, unlocated


def classify(drafts: list[ClauseDraft], llm: LLM, session: Session | None, use_cache: bool, cache_tag: str = "") -> None:
    system = load_prompt("classify").replace("{catalogue}", get_ontology().prompt_catalogue())
    for b in range(0, len(drafts), CLASSIFY_BATCH):
        batch = drafts[b : b + CLASSIFY_BATCH]
        user = "\n".join(f"{i + 1}. {d.text}" for i, d in enumerate(batch))
        data = llm.complete_json("classify", system, user, session=session, use_cache=use_cache, cache_tag=cache_tag)
        results = data.get("results")
        if not isinstance(results, list):
            raise LLMError("classification output has no 'results' list")
        by_index = {}
        for r in results:
            if isinstance(r, dict) and isinstance(r.get("index"), int):
                by_index[r["index"]] = r
        for i, d in enumerate(batch):
            r = by_index.get(i + 1, {})
            concepts = r.get("concepts") or []
            d.concepts = [str(c).strip() for c in concepts if isinstance(c, (str, int)) and str(c).strip()]
            try:
                d.confidence = float(r.get("confidence", 0.0))
            except (TypeError, ValueError):
                d.confidence = -1.0  # malformed -> SHACL rejects it


def extract(text: str, llm: LLM, session: Session | None = None, use_cache: bool = True, cache_tag: str = "") -> ExtractionResult:
    drafts, unlocated = segment(text, llm, session, use_cache, cache_tag)
    # de-duplicate identical spans the model may have repeated
    seen: set[tuple[int, int, str]] = set()
    unique = []
    for d in drafts:
        key = (d.span_start, d.span_end, d.text)
        if key not in seen:
            seen.add(key)
            unique.append(d)
    classify(unique, llm, session, use_cache, cache_tag)
    kept = [d for d in unique if d.concepts]
    dropped = len(unique) - len(kept)
    kept.sort(key=lambda d: (d.span_start if d.span_start >= 0 else 10**12))
    for pos, d in enumerate(kept, start=1):
        d.position = pos
    return ExtractionResult(clauses=kept, unlocated=unlocated, dropped_irrelevant=dropped)


def describe(result: ExtractionResult) -> str:
    return json.dumps(
        {"clauses": len(result.clauses), "unlocated": len(result.unlocated), "droppedIrrelevant": result.dropped_irrelevant},
        sort_keys=True,
    )

