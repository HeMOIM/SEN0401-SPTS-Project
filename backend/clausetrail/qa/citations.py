"""Citation checker: every sentence of an answer must cite a retrieved clause, and none may give legal advice."""

from __future__ import annotations

import re
from dataclasses import dataclass, field

NO_SUPPORTED_CHANGE = "No supported change found"

CITATION = re.compile(r"\[\s*(v\d+-c\d+(?:\s*[,;]\s*v\d+-c\d+)*)\s*\]", re.I)
CLAUSE_ID = re.compile(r"v\d+-c\d+", re.I)

# Statements that judge legality or advise on legal action are not allowed in answers.
LEGAL_JUDGEMENT = re.compile(
    r"\b(un)?lawful(ly|ness)?\b|\billegal(ly)?\b|\blegally\b|\blegal advice\b|\b(non-?)?complian(t|ce)\b"
    r"|\bviolat(e|es|ed|ing|ion)\b|\bbreach(es|ed)?\b|\bin accordance with (the )?(law|gdpr|kvkk)\b"
    r"|\byou should (sue|file a (claim|lawsuit)|consult a lawyer)\b",
    re.I,
)


@dataclass
class SentenceCheck:
    text: str
    citations: list[str]
    ok: bool
    problem: str = ""


@dataclass
class CitationReport:
    sentences: list[SentenceCheck] = field(default_factory=list)

    @property
    def supported(self) -> bool:
        return bool(self.sentences) and all(s.ok for s in self.sentences)

    @property
    def cited(self) -> list[str]:
        out: list[str] = []
        for s in self.sentences:
            for c in s.citations:
                if c not in out:
                    out.append(c)
        return out


def split_sentences(text: str) -> list[str]:
    parts: list[str] = []
    for line in text.replace("\r", "\n").split("\n"):
        line = re.sub(r"^\s*([-*\u2022]|\d+[.)])\s+", "", line).strip()
        if not line:
            continue
        # split after ., ! or ? (optionally preceded by a citation) followed by whitespace + capital/quote
        pieces = re.split(r"(?<=[.!?])\s+(?=[\"'(\[A-Z0-9])", line)
        parts.extend(p.strip() for p in pieces if p.strip())
    # a dangling citation like "[v7-c41]." that got split off belongs to the previous sentence
    merged: list[str] = []
    for p in parts:
        if merged and re.fullmatch(r"(\[[^\]]+\]\s*)+[.!?]?", p):
            merged[-1] = merged[-1] + " " + p
        else:
            merged.append(p)
    return merged


def check_answer(text: str, allowed_ids: set[str]) -> CitationReport:
    allowed = {a.lower() for a in allowed_ids}
    report = CitationReport()
    for sentence in split_sentences(text):
        ids: list[str] = []
        for group in CITATION.findall(sentence):
            ids.extend(m.lower() for m in CLAUSE_ID.findall(group))
        if not ids:
            report.sentences.append(SentenceCheck(sentence, [], False, "no clause citation"))
            continue
        unknown = [i for i in ids if i not in allowed]
        if unknown:
            report.sentences.append(SentenceCheck(sentence, ids, False, f"cites clauses that were not retrieved: {', '.join(unknown)}"))
            continue
        if LEGAL_JUDGEMENT.search(CITATION.sub("", sentence)):
            report.sentences.append(SentenceCheck(sentence, ids, False, "states a legal judgement"))
            continue
        report.sentences.append(SentenceCheck(sentence, ids, True))
    return report
