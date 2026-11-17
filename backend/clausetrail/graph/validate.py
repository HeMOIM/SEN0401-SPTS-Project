"""SHACL validation (pySHACL) against the ClauseTrail shapes and ontology."""

from __future__ import annotations

from dataclasses import dataclass

import pyshacl
from rdflib import Graph

from .ontology import get_ontology


@dataclass
class ValidationResult:
    conforms: bool
    report: str
    violations: int

    def summary(self, limit: int = 6) -> str:
        msgs = [line.strip() for line in self.report.splitlines() if line.strip().startswith(("Message:", "Focus Node:", "Value Node:"))]
        return "\n".join(msgs[: limit * 3])


def validate_graph(data: Graph, check_ontology: bool = False) -> ValidationResult:
    """Validate ``data`` with the ontology mixed in (concepts must exist in it).

    ``check_ontology`` also runs the quality rules on the concept schemes themselves
    (the CI gate does; the pipeline skips them because the ontology does not change per run).
    """
    onto = get_ontology()
    merged = Graph()
    for t in data:
        merged.add(t)
    for t in onto.graph:
        merged.add(t)
    conforms, report_graph, report_text = pyshacl.validate(
        merged,
        shacl_graph=onto.shapes if check_ontology else onto.data_shapes,
        inference="none",
        advanced=True,
        allow_warnings=True,
    )
    violations = report_text.count("Constraint Violation")
    return ValidationResult(bool(conforms), report_text, violations)
