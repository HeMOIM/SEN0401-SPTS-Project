"""Change engine: compare two policy versions per privacy concept with SPARQL.

A clause counts as *added* for concept C when its text (hash) does not occur in the
older version and it is classified as C; *removed* is the mirror image. An added
and a removed clause about the same concept whose texts are similar are paired
into one *modified* record. Clauses whose text is unchanged never produce a change,
even if the classifier labelled them differently, so a re-classification cannot
show up as a policy change.
"""

from __future__ import annotations

import difflib
from dataclasses import dataclass

from rdflib import Graph, Literal, URIRef
from rdflib.namespace import RDF, RDFS, SKOS, XSD

from .namespaces import CT, CTC, bind, iris
from .ontology import get_ontology

PREFIXES = """
PREFIX ct: <https://w3id.org/clausetrail/ontology#>
PREFIX skos: <http://www.w3.org/2004/02/skos/core#>
"""

# "clauses about concept X present in the newer version but not in the older one"
ADDED_QUERY = PREFIXES + """
SELECT ?clause ?pos ?text ?concept WHERE {
    ?clause ct:inVersion ?to ;
            ct:clauseHash ?hash ;
            ct:position ?pos ;
            ct:clauseText ?text ;
            ct:classifiedAs ?concept .
    FILTER NOT EXISTS { ?other ct:inVersion ?from ; ct:clauseHash ?hash . }
}
"""

REMOVED_QUERY = PREFIXES + """
SELECT ?clause ?pos ?text ?concept WHERE {
    ?clause ct:inVersion ?from ;
            ct:clauseHash ?hash ;
            ct:position ?pos ;
            ct:clauseText ?text ;
            ct:classifiedAs ?concept .
    FILTER NOT EXISTS { ?other ct:inVersion ?to ; ct:clauseHash ?hash . }
}
"""

MODIFIED_SIMILARITY = 0.6


@dataclass
class ClauseRef:
    iri: str
    version_no: int
    position: int
    text: str

    @property
    def clause_id(self) -> str:
        return f"v{self.version_no}-c{self.position}"

    def as_dict(self) -> dict:
        return {"id": self.clause_id, "iri": self.iri, "versionNo": self.version_no, "position": self.position, "text": self.text}


@dataclass
class ChangeItem:
    concept: str
    change_type: str  # added | removed | modified
    old: ClauseRef | None
    new: ClauseRef | None

    @property
    def clause_ids(self) -> list[str]:
        return [c.clause_id for c in (self.old, self.new) if c is not None]

    def as_dict(self) -> dict:
        onto = get_ontology()
        concept = onto.get(self.concept)
        top = onto.get(onto.top_of(self.concept))
        return {
            "concept": self.concept,
            "conceptLabel": concept.label if concept else self.concept,
            "kind": concept.kind if concept else "",
            "kindLabel": concept.kind_label if concept else "",
            "category": top.id if top else self.concept,
            "categoryLabel": top.label if top else self.concept,
            "changeType": self.change_type,
            "oldClause": self.old.as_dict() if self.old else None,
            "newClause": self.new.as_dict() if self.new else None,
        }


def _rows(graph: Graph, query: str, from_iri: URIRef, to_iri: URIRef, version_no: int) -> dict[str, list[ClauseRef]]:
    by_concept: dict[str, list[ClauseRef]] = {}
    for row in graph.query(query, initBindings={"from": from_iri, "to": to_iri}):
        concept = str(row.concept)[len(str(CTC)):] if str(row.concept).startswith(str(CTC)) else str(row.concept)
        ref = ClauseRef(str(row.clause), version_no, int(row.pos), str(row.text))
        by_concept.setdefault(concept, []).append(ref)
    return by_concept


def compute_changes(graph: Graph, slug: str, from_no: int, to_no: int) -> list[ChangeItem]:
    """``graph`` must contain both version graphs (see GraphStore.union)."""
    from_iri, to_iri = iris.version(slug, from_no), iris.version(slug, to_no)
    added = _rows(graph, ADDED_QUERY, from_iri, to_iri, to_no)
    removed = _rows(graph, REMOVED_QUERY, from_iri, to_iri, from_no)

    items: list[ChangeItem] = []
    for concept in sorted(set(added) | set(removed)):
        news = sorted(added.get(concept, []), key=lambda r: r.position)
        olds = sorted(removed.get(concept, []), key=lambda r: r.position)
        # greedy pairing of the most similar removed/added clauses -> modified
        pairs = []
        for o in olds:
            for n in news:
                ratio = difflib.SequenceMatcher(None, o.text, n.text, autojunk=False).ratio()
                if ratio >= MODIFIED_SIMILARITY:
                    pairs.append((ratio, o, n))
        used_old, used_new = set(), set()
        for ratio, o, n in sorted(pairs, key=lambda p: -p[0]):
            if o.iri in used_old or n.iri in used_new:
                continue
            used_old.add(o.iri)
            used_new.add(n.iri)
            items.append(ChangeItem(concept, "modified", o, n))
        items.extend(ChangeItem(concept, "added", None, n) for n in news if n.iri not in used_new)
        items.extend(ChangeItem(concept, "removed", o, None) for o in olds if o.iri not in used_old)
    items.sort(key=lambda i: (i.concept, (i.new or i.old).position))
    return items


def changes_to_graph(items: list[ChangeItem], slug: str, from_no: int, to_no: int) -> Graph:
    g = Graph()
    bind(g)
    from_iri, to_iri = iris.version(slug, from_no), iris.version(slug, to_no)
    for item in items:
        node = iris.change(slug, from_no, to_no, item.concept, item.old.position if item.old else None, item.new.position if item.new else None)
        g.add((node, RDF.type, CT.ChangeRecord))
        g.add((node, CT.fromVersion, from_iri))
        g.add((node, CT.toVersion, to_iri))
        g.add((node, CT.concept, CTC[item.concept]))
        g.add((node, CT.changeType, {"added": CT.Added, "removed": CT.Removed, "modified": CT.Modified}[item.change_type]))
        if item.old:
            g.add((node, CT.oldClause, URIRef(item.old.iri)))
        if item.new:
            g.add((node, CT.newClause, URIRef(item.new.iri)))
    return g


def export_change_set(items: list[ChangeItem], slug: str, service_name: str, from_no: int, to_no: int, version_graphs: Graph) -> Graph:
    """Self-contained Turtle export: change records + the clauses, versions and concepts they reference."""
    g = changes_to_graph(items, slug, from_no, to_no)
    onto = get_ontology()
    for v in (from_no, to_no):
        ver = iris.version(slug, v)
        for p in (RDF.type, CT.versionNo, CT.capturedAt, CT.docHash, CT.sourceUrl, CT.ofService, CT.anchoredBy):
            for o in version_graphs.objects(ver, p):
                g.add((ver, p, o))
        for anchor in version_graphs.objects(ver, CT.anchoredBy):
            for p, o in version_graphs.predicate_objects(anchor):
                g.add((anchor, p, o))
    svc = iris.service(slug)
    g.add((svc, RDF.type, CT.Service))
    g.add((svc, RDFS.label, Literal(service_name)))
    clause_iris = {URIRef(c.iri) for i in items for c in (i.old, i.new) if c}
    for cl in clause_iris:
        for p in (RDF.type, CT.inVersion, CT.clauseId, CT.position, CT.clauseText, CT.clauseHash, CT.classifiedAs):
            for o in version_graphs.objects(cl, p):
                g.add((cl, p, o))
    for concept in {i.concept for i in items}:
        c = onto.get(concept)
        if c:
            g.add((CTC[concept], SKOS.prefLabel, Literal(c.label, lang="en")))
            g.add((CTC[concept], RDF.type, CT[c.kind]))
    return g


def changed_categories(items: list[ChangeItem]) -> list[dict]:
    """Top-level categories touched by a set of changes, for timeline chips."""
    onto = get_ontology()
    seen: dict[str, dict] = {}
    for item in items:
        top = onto.get(onto.top_of(item.concept))
        if top and top.id not in seen:
            seen[top.id] = {"id": top.id, "label": top.label, "kind": top.kind}
    return sorted(seen.values(), key=lambda c: (c["kind"], c["label"]))


def items_from_change_graph(graph: Graph, version_graphs: Graph, slug: str, to_no: int) -> list[ChangeItem]:
    """Read stored change records whose toVersion is ``to_no``."""
    to_iri = iris.version(slug, to_no)
    items = []
    for node in graph.subjects(CT.toVersion, to_iri):
        concept = str(graph.value(node, CT.concept))[len(str(CTC)):]
        ctype = {CT.Added: "added", CT.Removed: "removed", CT.Modified: "modified"}[graph.value(node, CT.changeType)]

        def ref(prop):
            cl = graph.value(node, prop)
            if cl is None:
                return None
            ver = version_graphs.value(cl, CT.inVersion)
            vno = version_graphs.value(ver, CT.versionNo) if ver is not None else None
            return ClauseRef(
                str(cl),
                int(vno) if vno is not None else 0,
                int(version_graphs.value(cl, CT.position) or 0),
                str(version_graphs.value(cl, CT.clauseText) or ""),
            )

        items.append(ChangeItem(concept, ctype, ref(CT.oldClause), ref(CT.newClause)))
    items.sort(key=lambda i: (i.concept, (i.new or i.old).position if (i.new or i.old) else 0))
    return items


__all__ = [
    "ADDED_QUERY", "REMOVED_QUERY", "ChangeItem", "ClauseRef", "compute_changes", "changes_to_graph",
    "export_change_set", "changed_categories", "items_from_change_graph", "XSD",
]
