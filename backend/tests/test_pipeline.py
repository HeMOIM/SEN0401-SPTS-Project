"""Clause pipeline: extraction, SHACL gate, retry/reject, review queue, publication, PROV-O."""

from __future__ import annotations

from pathlib import Path

from rdflib.namespace import PROV

from clausetrail.graph.namespaces import CT, iris
from clausetrail.graph.validate import validate_graph
from clausetrail.models import VersionState
from clausetrail.pipeline.process import (
    approve_clause,
    approve_publication,
    correct_clause,
    process_pending,
    process_version,
    reject_clause,
    review_queue,
)
from clausetrail.registry import add_service

from fakes import CorruptingLLM, FakeLLM
from seed import fillers, insert_version

FIXTURES = Path(__file__).resolve().parent / "fixtures"


def _operator(session):
    from clausetrail.models import Operator

    op = Operator(name="Club operator", role="operator", token_hash="x" * 64)
    session.add(op)
    session.flush()
    return op


def test_valid_version_is_published_with_clauses_and_provenance(session, store, llm):
    svc = add_service(session, "streamly")
    v = insert_version(session, svc, 1, "Streamly Privacy\n" + "\n".join(fillers(10)), __import__("datetime").datetime(2026, 9, 1))
    process_version(session, v, llm, store)

    assert v.state == VersionState.PUBLISHED
    assert len(v.clauses) == 10
    assert all(c.concepts and 0 <= c.confidence <= 1 for c in v.clauses)
    assert [c.position for c in v.clauses] == list(range(1, 11))
    for c in v.clauses:
        assert v.text[c.span_start : c.span_end] == c.text  # spans point at the original wording

    g = store.graph(iris.version_graph("streamly", 1))
    ver = iris.version("streamly", 1)
    assert (ver, CT.status, CT.Published) in g
    run = g.value(iris.clause("streamly", 1, 1), PROV.wasGeneratedBy)
    assert g.value(run, CT.modelName).toPython() == "fake-llm-1"
    assert g.value(run, CT.promptVersion).toPython() == "v1"
    assert g.value(ver, PROV.wasGeneratedBy) is not None  # crawl run
    assert validate_graph(g).conforms


def test_low_confidence_clauses_go_to_review_queue_and_block_publication(session, store):
    llm = FakeLLM(overrides={"notification settings": (["PrivacyControls"], 0.55)})
    svc = add_service(session, "streamly")
    v = insert_version(session, svc, 1, "\n".join(fillers(8)), __import__("datetime").datetime(2026, 9, 1))
    process_version(session, v, llm, store)

    assert v.state == VersionState.IN_REVIEW
    queue = review_queue(session)
    assert [c.text for c in queue["low_confidence"]] == [fillers(8)[4]]
    assert not store.has_graph(iris.version_graph("streamly", 1))  # nothing published yet

    op = _operator(session)
    clause = queue["low_confidence"][0]
    correct_clause(session, clause, ["PrivacyControls", "RightToObject"], op)
    approve_publication(session, v, op, store)
    assert v.state == VersionState.PUBLISHED
    g = store.graph(iris.version_graph("streamly", 1))
    cl = iris.clause("streamly", 1, clause.position)
    assert (cl, CT.reviewed, None) in g and g.value(cl, CT.reviewed).toPython() is True
    assert g.value(cl, CT.reviewedBy) == iris.operator(op.id)


def test_operator_can_approve_or_reject_low_confidence_clauses(session, store):
    llm = FakeLLM(overrides={"(section 2)": (["ServiceProviders"], 0.4), "(section 3)": (["DeviceInformation"], 0.5)})
    svc = add_service(session, "streamly")
    v = insert_version(session, svc, 1, "\n".join(fillers(6)), __import__("datetime").datetime(2026, 9, 1))
    process_version(session, v, llm, store)
    op = _operator(session)
    low = review_queue(session)["low_confidence"]
    assert len(low) == 2
    approve_clause(session, low[0], op)
    reject_clause(session, low[1], op)
    approve_publication(session, v, op, store)
    g = store.graph(iris.version_graph("streamly", 1))
    clauses = set(g.subjects(CT.inVersion, iris.version("streamly", 1)))
    assert len(clauses) == 5  # the rejected clause is not published


def test_concept_outside_ontology_is_retried_once_then_rejected(session, store):
    """Rejection scenario: SHACL rejects an unknown concept; the version is never published or anchored."""
    llm = CorruptingLLM(mode="always")
    svc = add_service(session, "streamly")
    v = insert_version(session, svc, 1, "\n".join(fillers(5)), __import__("datetime").datetime(2026, 9, 1))
    process_version(session, v, llm, store)

    assert v.state == VersionState.REJECTED
    assert v.extraction_attempts == 2
    assert "MadeUpConcept" in v.rejection_reason or "privacy ontology" in v.rejection_reason
    assert not store.has_graph(iris.version_graph("streamly", 1))
    assert v.anchor_tx is None
    queue = review_queue(session)
    assert v in queue["rejected"]
    from clausetrail.models import ExtractionRun

    runs = session.query(ExtractionRun).filter_by(version_id=v.id).all()
    assert [r.outcome for r in runs] == ["invalid", "invalid"]
    assert all("Constraint Violation" in r.report for r in runs)


def test_invalid_output_retry_can_succeed(session, store):
    llm = CorruptingLLM(mode="first")
    svc = add_service(session, "streamly")
    v = insert_version(session, svc, 1, "\n".join(fillers(5)), __import__("datetime").datetime(2026, 9, 1))
    process_version(session, v, llm, store)
    assert v.state == VersionState.PUBLISHED
    assert v.extraction_attempts == 2


def test_llm_outage_leaves_version_captured_for_next_run(session, store):
    llm = FakeLLM(fail_stages={"segment"})
    svc = add_service(session, "streamly")
    v = insert_version(session, svc, 1, "\n".join(fillers(5)), __import__("datetime").datetime(2026, 9, 1))
    process_version(session, v, llm, store)
    assert v.state == VersionState.CAPTURED
    process_version(session, v, FakeLLM(), store)
    assert v.state == VersionState.PUBLISHED


def test_pending_run_stops_at_the_first_llm_outage(session, store):
    from datetime import datetime

    svc = add_service(session, "streamly")
    v1 = insert_version(session, svc, 1, "\n".join(fillers(5)), datetime(2026, 9, 1))
    v2 = insert_version(session, svc, 2, "\n".join(fillers(6)), datetime(2026, 10, 1))
    llm = FakeLLM(fail_stages={"segment"})
    assert process_pending(session, llm, store) == [v1]  # v2 is not even tried while the API is down
    assert v1.state == VersionState.CAPTURED and v2.state == VersionState.CAPTURED
    assert [v.version_no for v in process_pending(session, FakeLLM(), store)] == [1, 2]
    assert v2.state == VersionState.PUBLISHED


def test_9000_word_real_policy(session, store):
    """Test case: a ~9,000-word real policy (TikTok snapshot from the evaluation set)."""
    text = (FIXTURES / "tiktok_privacy_2026-11-17.txt").read_text()
    assert len(text.split()) > 8000
    svc = add_service(session, "tiktok")
    v = insert_version(session, svc, 1, text, __import__("datetime").datetime(2026, 11, 17))
    llm = FakeLLM()
    process_version(session, v, llm, store)

    assert v.state == VersionState.IN_REVIEW  # policies say "may" a lot -> low-confidence clauses
    assert llm.calls.count("segment") >= 8  # long text is chunked
    assert len(v.clauses) > 100
    assert all(c.concepts and c.confidence is not None for c in v.clauses)
    assert all(v.text[c.span_start : c.span_end] == c.text for c in v.clauses)
    low = [c for c in review_queue(session)["low_confidence"] if c.version_id == v.id]
    assert low and all(c.confidence < 0.75 for c in low)
    assert all(c.review_status == "auto" for c in v.clauses if c.confidence >= 0.75)
