"""Competency questions (LOT requirements, docs/ontology/ORSD.md) answered with SPARQL on the graph store."""

from __future__ import annotations

from pathlib import Path

import pytest

QUERIES = Path(__file__).resolve().parents[2] / "ontology" / "queries"


def run(store, name):
    return [tuple(None if v is None else v.toPython() for v in row) for row in store.query((QUERIES / name).read_text())]


def test_cq1_clauses_about_location(chatterbox, store):
    rows = run(store, "cq1-clauses-about-concept.rq")
    assert [r[0] for r in rows] == ["v7-c41"]


def test_cq2_location_sharing_added_in_v7(chatterbox, store):
    rows = run(store, "cq2-added-between-versions.rq")
    assert [r[0] for r in rows] == ["v7-c41"]


def test_cq3_changed_categories(chatterbox, store):
    rows = {(cat, change) for cat, change, _ in run(store, "cq3-changed-categories.rq")}
    assert ("Location", "added") in rows and ("Third-party sharing", "added") in rows
    assert ("Fixed retention period", "modified") in rows and ("Contact details", "added") in rows


def test_cq4_recipients_of_location(chatterbox, store):
    assert run(store, "cq4-recipients-of-data.rq") == [("Advertising partners", "v7-c41")]


def test_cq5_version_provenance_and_anchor(chatterbox, store):
    (row,) = run(store, "cq5-version-provenance.rq")
    captured, crawl_run, started, doc_hash, tx, block_time, contract = row
    assert captured.year == 2026 and len(doc_hash) == 64 and tx.startswith("0x") and block_time is not None


def test_cq6_clause_provenance(chatterbox, store):
    (row,) = run(store, "cq6-clause-provenance.rq")
    assert row[0] == "fake-llm-1" and row[1] == "v1"


def test_cq7_anchor_coverage(chatterbox, store):
    assert run(store, "cq7-anchor-coverage.rq") == [(4, 4)]


def test_cq8_user_rights_with_kvkk(chatterbox, store):
    rights = {(r, k) for r, k, _ in run(store, "cq8-user-rights.rq")}
    assert ("Right to erasure", "KVKK Art. 11(1)(e)") in rights


def test_cq9_timeline(chatterbox, store):
    rows = run(store, "cq9-timeline.rq")
    assert [r[0] for r in rows] == [4, 5, 6, 7]
    assert rows[0][2] == 0 and all(r[2] > 0 for r in rows[1:])


@pytest.mark.parametrize("path", sorted(QUERIES.glob("*.rq")), ids=lambda p: p.stem)
def test_every_query_parses(path):
    from rdflib.plugins.sparql import prepareQuery

    prepareQuery(path.read_text())
