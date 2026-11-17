"""Read-only access to the privacy ontology (OWL core + SKOS concept schemes + SHACL shapes)."""

from __future__ import annotations

from dataclasses import dataclass, field
from functools import lru_cache
from pathlib import Path

from rdflib import Graph, Literal, URIRef
from rdflib.namespace import OWL, RDF, SKOS

from ..config import get_settings
from .namespaces import CT, CTC

KIND_LABELS = {
    "DataCategory": "Data category",
    "Purpose": "Purpose",
    "Recipient": "Recipient",
    "Retention": "Retention",
    "UserRight": "User right",
}


@dataclass
class Concept:
    id: str
    iri: str
    label: str
    alt_labels: list[str]
    definition: str
    kind: str
    scheme: str
    broader: str | None
    deprecated: bool
    kvkk: str | None = None
    gdpr: str | None = None
    narrower: list[str] = field(default_factory=list)
    top: str = ""

    @property
    def kind_label(self) -> str:
        return KIND_LABELS.get(self.kind, self.kind)

    def as_dict(self) -> dict:
        return {
            "id": self.id,
            "iri": self.iri,
            "label": self.label,
            "altLabels": self.alt_labels,
            "definition": self.definition,
            "kind": self.kind,
            "kindLabel": self.kind_label,
            "scheme": self.scheme,
            "broader": self.broader,
            "top": self.top,
            "deprecated": self.deprecated,
            "kvkk": self.kvkk,
            "gdpr": self.gdpr,
        }


class Ontology:
    def __init__(self, ontology_dir: Path) -> None:
        self.dir = ontology_dir
        self.core = Graph().parse(ontology_dir / "clausetrail.ttl", format="turtle")
        self.concept_graph = Graph().parse(ontology_dir / "concepts.ttl", format="turtle")
        self.shapes = Graph().parse(ontology_dir / "shapes.ttl", format="turtle")
        self.data_shapes = self._without_shape(self.shapes, "PrivacyConceptQualityShape")
        self.graph = Graph()
        for t in self.core:
            self.graph.add(t)
        for t in self.concept_graph:
            self.graph.add(t)
        self.concepts: dict[str, Concept] = {}
        self._index()

    @staticmethod
    def _without_shape(shapes: Graph, local_name: str) -> Graph:
        """Shapes graph minus one shape (and its blank-node property shapes)."""
        target = URIRef("https://w3id.org/clausetrail/shapes#" + local_name)
        drop = set()
        stack = [target]
        while stack:
            node = stack.pop()
            if node in drop:
                continue
            drop.add(node)
            for o in shapes.objects(node, None):
                if not isinstance(o, (URIRef, Literal)):
                    stack.append(o)
        out = Graph()
        for prefix, ns in shapes.namespaces():
            out.bind(prefix, ns)
        for t in shapes:
            if t[0] not in drop:
                out.add(t)
        return out

    def _index(self) -> None:
        g = self.graph
        kinds = {CT[k]: k for k in KIND_LABELS}
        for s in set(g.subjects(SKOS.inScheme, None)):
            if not str(s).startswith(str(CTC)):
                continue
            kind = next((kinds[o] for o in g.objects(s, RDF.type) if o in kinds), "")
            broader = g.value(s, SKOS.broader)
            dep = g.value(s, OWL.deprecated)
            cid = str(s)[len(str(CTC)):]
            self.concepts[cid] = Concept(
                id=cid,
                iri=str(s),
                label=str(g.value(s, SKOS.prefLabel) or cid),
                alt_labels=sorted(str(a) for a in g.objects(s, SKOS.altLabel)),
                definition=str(g.value(s, SKOS.definition) or ""),
                kind=kind,
                scheme=str(g.value(s, SKOS.inScheme))[len(str(CTC)):],
                broader=str(broader)[len(str(CTC)):] if broader else None,
                deprecated=bool(dep.toPython()) if isinstance(dep, Literal) else False,
                kvkk=str(g.value(s, CT.kvkkReference)) if g.value(s, CT.kvkkReference) else None,
                gdpr=str(g.value(s, CT.gdprReference)) if g.value(s, CT.gdprReference) else None,
            )
        for c in self.concepts.values():
            if c.broader and c.broader in self.concepts:
                self.concepts[c.broader].narrower.append(c.id)
        for c in self.concepts.values():
            top = c
            seen = set()
            while top.broader and top.broader in self.concepts and top.id not in seen:
                seen.add(top.id)
                top = self.concepts[top.broader]
            c.top = top.id

    # ------------------------------------------------------------------
    def get(self, cid: str) -> Concept | None:
        return self.concepts.get(cid)

    def id_of(self, iri: str | URIRef) -> str:
        s = str(iri)
        return s[len(str(CTC)):] if s.startswith(str(CTC)) else s

    def active(self) -> list[Concept]:
        return [c for c in self.concepts.values() if not c.deprecated]

    def top_concepts(self) -> list[Concept]:
        return [c for c in self.concepts.values() if c.broader is None]

    def top_of(self, cid: str) -> str:
        c = self.concepts.get(cid)
        return c.top if c else cid

    def descendants(self, cid: str) -> set[str]:
        out = {cid}
        stack = [cid]
        while stack:
            cur = self.concepts.get(stack.pop())
            if cur is None:
                continue
            for n in cur.narrower:
                if n not in out:
                    out.add(n)
                    stack.append(n)
        return out

    def label(self, cid: str) -> str:
        c = self.concepts.get(cid)
        return c.label if c else cid

    def prompt_catalogue(self) -> str:
        """Compact concept list for LLM prompts: id | kind | label | definition."""
        lines = []
        for scheme in ["DataCategories", "Purposes", "Recipients", "RetentionPeriods", "UserRights"]:
            lines.append(f"## {scheme}")
            for c in sorted((c for c in self.active() if c.scheme == scheme), key=lambda c: (c.top, c.broader is not None, c.id)):
                indent = "  " if c.broader else ""
                lines.append(f"{indent}{c.id} | {c.label} | {c.definition}")
        return "\n".join(lines)


@lru_cache
def _load(path: str) -> Ontology:
    return Ontology(Path(path))


def get_ontology() -> Ontology:
    return _load(str(get_settings().ontology_dir))
