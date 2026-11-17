"""Namespaces and the stable IRI scheme.

Every service, version, clause, change record and run gets an IRI under
``PUBLIC_BASE_IRI``; the API dereferences them with content negotiation
(``/id/...``), and the on-chain record points to the version IRI through
(serviceId, versionNo).
"""

from __future__ import annotations

from urllib.parse import quote

from rdflib import Namespace, URIRef
from rdflib.namespace import DCTERMS, OWL, PROV, RDF, RDFS, SKOS, XSD

from ..config import get_settings

CT = Namespace("https://w3id.org/clausetrail/ontology#")
CTC = Namespace("https://w3id.org/clausetrail/concept/")
DPV = Namespace("https://w3id.org/dpv#")

__all__ = ["CT", "CTC", "DPV", "DCTERMS", "OWL", "PROV", "RDF", "RDFS", "SKOS", "XSD", "iris", "bind"]


def bind(graph) -> None:
    graph.bind("ct", CT)
    graph.bind("ctc", CTC)
    graph.bind("prov", PROV)
    graph.bind("skos", SKOS)
    graph.bind("dct", DCTERMS)
    graph.bind("xsd", XSD)
    graph.bind("owl", OWL)
    graph.bind("ctid", Namespace(get_settings().public_base_iri))


class _Iris:
    @property
    def base(self) -> str:
        base = get_settings().public_base_iri
        return base if base.endswith("/") else base + "/"

    def services_graph(self) -> URIRef:
        return URIRef(self.base + "graph/services")

    def changes_graph(self, slug: str) -> URIRef:
        return URIRef(self.base + f"graph/service/{slug}/changes")

    def version_graph(self, slug: str, version_no: int) -> URIRef:
        return URIRef(self.base + f"graph/service/{slug}/version/{version_no}")

    def service(self, slug: str) -> URIRef:
        return URIRef(self.base + f"service/{slug}")

    def version(self, slug: str, version_no: int) -> URIRef:
        return URIRef(self.base + f"service/{slug}/version/{version_no}")

    def clause(self, slug: str, version_no: int, position: int) -> URIRef:
        return URIRef(self.base + f"service/{slug}/version/{version_no}/clause/{position}")

    def anchor(self, slug: str, version_no: int) -> URIRef:
        return URIRef(self.base + f"service/{slug}/version/{version_no}/anchor")

    def change(self, slug: str, from_no: int, to_no: int, concept: str, old_pos: int | None, new_pos: int | None) -> URIRef:
        parts = []
        if old_pos is not None:
            parts.append(f"o{old_pos}")
        if new_pos is not None:
            parts.append(f"n{new_pos}")
        return URIRef(self.base + f"service/{slug}/change/v{from_no}-v{to_no}/{quote(concept)}/{'-'.join(parts)}")

    def crawl_run(self, run_id: int) -> URIRef:
        return URIRef(self.base + f"run/crawl/{run_id}")

    def extraction_run(self, run_id: int) -> URIRef:
        return URIRef(self.base + f"run/extraction/{run_id}")

    def operator(self, operator_id: int) -> URIRef:
        return URIRef(self.base + f"operator/{operator_id}")

    def concept(self, local_name: str) -> URIRef:
        return CTC[local_name]

    def parse_clause_id(self, clause_id: str) -> tuple[int, int]:
        """'v7-c41' -> (7, 41)"""
        v, c = clause_id.lower().split("-")
        return int(v[1:]), int(c[1:])


iris = _Iris()
