"""SHACL gate: the ontology and all RDF the system produces must conform (CI runs pySHACL on both)."""

from __future__ import annotations

import os
from pathlib import Path

from rdflib import Graph

from clausetrail.cli import main as cli
from clausetrail.graph.validate import validate_graph


def test_ontology_and_concept_schemes_conform():
    res = validate_graph(Graph(), check_ontology=True)
    assert res.conforms, res.report


def test_every_concept_is_dpv_aligned_and_labelled():
    from clausetrail.graph.ontology import get_ontology
    from rdflib.namespace import SKOS
    from rdflib import URIRef

    onto = get_ontology()
    g = onto.graph
    unmapped = []
    for c in onto.concepts.values():
        maps = [o for p in (SKOS.exactMatch, SKOS.closeMatch, SKOS.relatedMatch) for o in g.objects(URIRef(c.iri), p)]
        if not maps and c.id != "RightToCompensation":  # no DPV concept exists for KVKK 11(1)(g)
            unmapped.append(c.id)
    assert unmapped == []
    assert len(onto.top_concepts()) >= 40
    assert {c.kind for c in onto.concepts.values()} == {"DataCategory", "Purpose", "Recipient", "Retention", "UserRight"}


def test_produced_graph_passes_the_gate(chatterbox, store, tmp_path):
    out = tmp_path / "produced.nq"
    store.ds.serialize(destination=str(out), format="nquads")
    assert cli(["shacl-gate", str(out)]) == 0
    target = os.environ.get("CLAUSETRAIL_GATE_OUT")
    if target:  # CI keeps the produced RDF as an artefact and gates it again in its own step
        Path(target).write_bytes(out.read_bytes())


def test_gate_fails_on_bad_rdf(tmp_path):
    bad = tmp_path / "bad.ttl"
    bad.write_text(
        """@prefix ct: <https://w3id.org/clausetrail/ontology#> .
<https://w3id.org/clausetrail/id/x> a ct:Clause ; ct:classifiedAs <https://w3id.org/clausetrail/concept/Invented> ."""
    )
    assert cli(["shacl-gate", str(bad)]) == 1
