"""The demo replay model ("clausetrail-demo-replay").

It stands in for the LLM in the demo so that every run gives the same, prepared result without a
network call or an API key, while the rest of the pipeline (chunking, locating spans, RDF, SHACL,
review, change records, anchoring) runs exactly as in production:

* ``segment`` returns the fixture clauses that occur verbatim in the chunk, in document order;
* ``classify`` returns each clause's concepts and confidence from the fixture. For a few Streamly
  clauses the fixture records an injected failure on given attempts (the first attempt has no cache
  tag, the retry is tagged ``attempt2``): the model answers with a scheme heading instead of a
  concept, which the SHACL gate rejects;
* every other stage (e.g. ``answer``) raises LLMError, so Q&A uses its extractive answer.

Its name is recorded on every extraction run, so the provenance shown for demo clauses is honest.
"""

from __future__ import annotations

import re

from sqlalchemy.orm import Session

from ..pipeline.llm import LLMError
from . import MODEL_NAME

_NUMBERED = re.compile(r"^(\d+)\.\s+(.*)$")


def attempt_of(cache_tag: str) -> int:
    """'' -> 1 (first attempt), 'attempt2' -> 2."""
    if cache_tag.startswith("attempt"):
        try:
            return int(cache_tag[len("attempt") :])
        except ValueError:
            return 1
    return 1


class DemoReplayLLM:
    model_name = MODEL_NAME

    def __init__(self, fixture: dict) -> None:
        self._clauses: dict[str, tuple[list[str], float]] = {}
        self._failures: dict[str, list[tuple[set[int], list[str]]]] = {}
        for app in fixture["apps"]:
            for doc in app["documents"]:
                for step in doc["steps"]:
                    for c in step["clauses"]:
                        self._clauses[c["text"]] = (list(c["concepts"]), float(c["confidence"]))
                for f in doc.get("failures", []):
                    self._failures.setdefault(f["text"], []).append((set(f["attempts"]), list(f["concepts"])))
        self._longest_first = sorted(self._clauses, key=len, reverse=True)

    def models_used(self) -> str:
        return self.model_name

    def complete_json(
        self,
        stage: str,
        system: str,
        user: str,
        *,
        session: Session | None = None,
        use_cache: bool = True,
        timeout: float | None = None,
        cache_tag: str = "",
    ) -> dict:
        if stage == "segment":
            return {"clauses": self.segment(user)}
        if stage == "classify":
            return {"results": self.classify(user, attempt_of(cache_tag))}
        raise LLMError(f"the demo replay model replays segmentation and classification only, not '{stage}'")

    def segment(self, chunk: str) -> list[str]:
        """Fixture clauses found verbatim in the chunk, in order (a longer clause wins an overlap)."""
        found: list[tuple[int, int, str]] = []
        for text in self._longest_first:
            start = chunk.find(text)
            while start != -1:
                found.append((start, start + len(text), text))
                start = chunk.find(text, start + 1)
        found.sort(key=lambda f: (f[0], f[0] - f[1]))
        out: list[str] = []
        end = -1
        for s, e, text in found:
            if s >= end:
                out.append(text)
                end = e
        return out

    def classify(self, numbered: str, attempt: int) -> list[dict]:
        results = []
        for line in numbered.split("\n"):
            m = _NUMBERED.match(line)
            if not m:
                continue
            text = m.group(2).strip()
            concepts, confidence = self._clauses.get(text, ([], 0.0))
            for attempts, wrong in self._failures.get(text, []):
                if attempt in attempts:
                    concepts = wrong
            results.append({"index": int(m.group(1)), "concepts": list(concepts), "confidence": confidence})
        return results
