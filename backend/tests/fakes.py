"""Test doubles for the LLM and the chain.

FakeLLM segments by line/sentence and classifies with a keyword table, which is
enough to exercise the pipeline mechanics (chunking, spans, RDF, SHACL, review
queue, change engine) deterministically. Real model quality is measured by
eval/evaluate.py, not by these tests.
"""

from __future__ import annotations

import json
import re
from datetime import datetime, timezone

from clausetrail.chain.anchor import AlreadyAnchored, AnchorError, AnchorReceipt, NotAuthorised, OnChainAnchor
from clausetrail.pipeline.llm import LLMError

KEYWORDS: list[tuple[str, list[str]]] = [
    (r"approximate location", ["ApproximateLocation"]),
    (r"precise location|gps", ["PreciseLocation"]),
    (r"\blocation\b", ["Location"]),
    (r"advertising partners", ["AdvertisingPartners"]),
    (r"relevant ads|personali[sz]ed ad|targeted ad", ["PersonalisedAdvertising"]),
    (r"\bads?\b|advertis", ["Advertising"]),
    (r"keep your messages for|retain .* for \d+|for \d+ days|for \d+ months", ["FixedPeriod"]),
    (r"\bmessages?\b", ["MessageContent"]),
    (r"email address", ["EmailAddress"]),
    (r"phone number", ["PhoneNumber"]),
    (r"address book|your contacts", ["AddressBook"]),
    (r"payment|credit card|card details", ["PaymentCardData"]),
    (r"delete your account|deletion of your", ["RightToErasure"]),
    (r"copy of your data|access your data|access to your", ["RightOfAccess"]),
    (r"\bdevice\b", ["DeviceInformation"]),
    (r"cookies", ["CookiesAndTrackers"]),
    (r"service providers", ["ServiceProviders"]),
    (r"law enforcement", ["LawEnforcement"]),
    (r"improve", ["ServiceImprovement"]),
    (r"security|fraud", ["SecurityAndFraud"]),
    (r"train(ing)? (our )?(ai|models|artificial)", ["AIModelTraining"]),
    (r"\bage\b|date of birth", ["Age"]),
    (r"third part", ["ThirdPartySharing"]),
    (r"affiliate|corporate group", ["Affiliates"]),
    (r"children|under the age", ["ChildrensData"]),
    (r"withdraw (your )?consent", ["RightToWithdrawConsent"]),
    (r"settings|opt out", ["PrivacyControls"]),
    (r"usage|how you use", ["UsageActivity"]),
    (r"\bname\b", ["Name"]),
]


def keyword_concepts(text: str) -> list[str]:
    low = text.lower()
    out: list[str] = []
    for pattern, concepts in KEYWORDS:
        if re.search(pattern, low):
            for c in concepts:
                if c not in out:
                    out.append(c)
    # keep the most specific location concept only
    if "Location" in out and ({"ApproximateLocation", "PreciseLocation"} & set(out)):
        out.remove("Location")
    if "Advertising" in out and "PersonalisedAdvertising" in out:
        out.remove("Advertising")
    return out[:4]


class FakeLLM:
    def __init__(self, model_name: str = "fake-llm-1", answer_mode: str = "good", overrides: dict | None = None,
                 fail_stages: set[str] | None = None) -> None:
        self.model_name = model_name
        self.answer_mode = answer_mode
        self.overrides = overrides or {}  # substring -> (concepts, confidence)
        self.fail_stages = fail_stages or set()
        self.calls: list[str] = []

    def models_used(self) -> str:
        return self.model_name

    def complete_json(self, stage, system, user, *, session=None, use_cache=True, timeout=None, cache_tag=""):
        self.calls.append(stage)
        if stage in self.fail_stages:
            raise LLMError(f"{stage}: simulated outage")
        if stage == "segment":
            clauses = []
            for line in user.split("\n"):
                line = line.strip()
                if not line:
                    continue
                clauses.extend(p.strip() for p in re.split(r"(?<=[.!?])\s+(?=[A-Z])", line) if p.strip())
            return {"clauses": clauses}
        if stage == "classify":
            results = []
            for line in user.split("\n"):
                m = re.match(r"^(\d+)\.\s+(.*)$", line)
                if not m:
                    continue
                idx, text = int(m.group(1)), m.group(2)
                concepts, conf = keyword_concepts(text), 0.95
                for sub, (cs, cf) in self.overrides.items():
                    if sub in text:
                        concepts, conf = list(cs), cf
                if concepts and re.search(r"\bmay\b|\bunclear\b", text.lower()) and not any(s in text for s in self.overrides):
                    conf = 0.6
                results.append({"index": idx, "concepts": concepts, "confidence": conf})
            return {"results": results}
        if stage == "answer":
            payload = json.loads(user)
            changes = payload["changes"]
            if self.answer_mode == "nothing":
                return {"answer": "No supported change found"}
            sentences = []
            for ch in changes:
                ids = [c["id"] for c in (ch.get("oldClause"), ch.get("newClause")) if c]
                topic = ", ".join(ch["concepts"]).lower()
                verb = {"added": "was added", "removed": "was removed", "modified": "was reworded"}[ch["type"]]
                sentences.append(f"A clause about {topic} {verb} [{', '.join(ids)}].")
            if self.answer_mode == "uncited":
                sentences.append("This is a big privacy change for you.")
            if self.answer_mode == "legal":
                sentences.append(f"This sharing is probably unlawful under the GDPR [{ids[0]}].")
            if self.answer_mode == "hallucinated":
                sentences.append("They also started selling your contacts [v9-c99].")
            return {"answer": " ".join(sentences)}
        raise AssertionError(stage)


class CorruptingLLM(FakeLLM):
    """Classifies one clause with a concept that is not in the ontology.

    mode="first": only on the first extraction attempt (the cached call), so the retry succeeds.
    mode="always": on every attempt, so the version gets rejected.
    """

    def __init__(self, mode: str = "always", **kw):
        super().__init__(**kw)
        self.mode = mode

    def complete_json(self, stage, system, user, **kw):
        data = super().complete_json(stage, system, user, **kw)
        first_attempt = kw.get("use_cache", True) and not kw.get("cache_tag")
        if stage == "classify" and (self.mode == "always" or first_attempt):
            for r in data["results"]:
                if r["concepts"]:
                    r["concepts"] = ["MadeUpConcept"]
                    break
        return data


class FakeChain:
    """In-memory stand-in for PolicyAnchor with optional failures."""

    def __init__(self, fail_times: int = 0, chain_id: int = 11155111, address: str = "0x" + "ab" * 20) -> None:
        self.address = address
        self.chain_id = chain_id
        self.fail_times = fail_times
        self.slots: dict[tuple[int, int], OnChainAnchor] = {}
        self.txs: dict[tuple[int, int], str] = {}
        self.gas_multipliers: list[float] = []
        self.authorised = True
        self.counter = 0

    def anchor(self, service_id, version_no, doc_hash, clause_root, gas_multiplier):
        self.gas_multipliers.append(gas_multiplier)
        if not self.authorised:
            raise NotAuthorised("NotAuthorised()")
        if self.fail_times > 0:
            self.fail_times -= 1
            raise AnchorError("replacement transaction underpriced")
        if (service_id, version_no) in self.slots:
            raise AlreadyAnchored(f"AlreadyAnchored({service_id}, {version_no})")
        self.counter += 1
        ts = int(datetime(2026, 11, 17, 12, 0, tzinfo=timezone.utc).timestamp()) + self.counter
        self.slots[(service_id, version_no)] = OnChainAnchor(doc_hash, clause_root, ts)
        tx = "0x" + f"{self.counter:064x}"
        self.txs[(service_id, version_no)] = tx
        return AnchorReceipt(tx, 1000 + self.counter, ts)

    def get_anchor(self, service_id, version_no):
        return self.slots.get((service_id, version_no), OnChainAnchor("00" * 32, "00" * 32, 0))

    def find_anchor_tx(self, service_id, version_no):
        return self.txs.get((service_id, version_no))
