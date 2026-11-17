"""Build RDF for services, policy versions, clauses, runs and anchors (with PROV-O provenance)."""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timezone
from decimal import Decimal

from rdflib import BNode, Graph, Literal, URIRef
from rdflib.namespace import PROV, RDF, RDFS, XSD

from .namespaces import CT, CTC, bind, iris


def _dt(value: datetime) -> Literal:
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return Literal(value.astimezone(timezone.utc).isoformat().replace("+00:00", "Z"), datatype=XSD.dateTime)


@dataclass
class ClauseData:
    position: int
    text: str
    clause_hash: str
    span_start: int
    span_end: int
    confidence: float
    concepts: list[str]
    reviewed: bool = False
    reviewed_by: tuple[int, str] | None = None  # (operator id, name)


@dataclass
class VersionData:
    service_id: int
    slug: str
    service_name: str
    policy_urls: list[str]
    version_no: int
    source_url: str
    captured_at: datetime
    doc_hash: str
    status: str  # Pending | Published | Rejected
    crawl_run_id: int
    crawl_started_at: datetime
    extraction_run_id: int
    model_name: str
    prompt_version: str
    extraction_started_at: datetime
    clauses: list[ClauseData] = field(default_factory=list)
    previous_version_no: int | None = None


def service_triples(g: Graph, service_id: int, slug: str, name: str, policy_urls: list[str], category: str = "") -> URIRef:
    s = iris.service(slug)
    g.add((s, RDF.type, CT.Service))
    g.add((s, CT.serviceId, Literal(service_id, datatype=XSD.integer)))
    g.add((s, CT.slug, Literal(slug, datatype=XSD.string)))
    g.add((s, RDFS.label, Literal(name)))
    if category:
        g.add((s, CT.serviceCategory, Literal(category)))
    for url in policy_urls:
        g.add((s, CT.policyUrl, Literal(url, datatype=XSD.anyURI)))
    return s


def build_version_graph(v: VersionData) -> Graph:
    g = Graph()
    bind(g)
    svc = service_triples(g, v.service_id, v.slug, v.service_name, v.policy_urls)
    ver = iris.version(v.slug, v.version_no)
    crawl = iris.crawl_run(v.crawl_run_id)
    run = iris.extraction_run(v.extraction_run_id)

    g.add((crawl, RDF.type, CT.CrawlRun))
    g.add((crawl, PROV.startedAtTime, _dt(v.crawl_started_at)))

    g.add((ver, RDF.type, CT.PolicyVersion))
    g.add((ver, RDFS.label, Literal(f"{v.service_name} v{v.version_no}")))
    g.add((ver, CT.ofService, svc))
    g.add((ver, CT.versionNo, Literal(v.version_no, datatype=XSD.integer)))
    g.add((ver, CT.capturedAt, _dt(v.captured_at)))
    g.add((ver, CT.sourceUrl, Literal(v.source_url, datatype=XSD.anyURI)))
    g.add((ver, CT.docHash, Literal(v.doc_hash, datatype=XSD.string)))
    g.add((ver, CT.status, CT[v.status]))
    g.add((ver, PROV.wasGeneratedBy, crawl))
    if v.previous_version_no is not None:
        prev = iris.version(v.slug, v.previous_version_no)
        g.add((ver, CT.previousVersion, prev))

    g.add((run, RDF.type, CT.ExtractionRun))
    g.add((run, CT.modelName, Literal(v.model_name, datatype=XSD.string)))
    g.add((run, CT.promptVersion, Literal(v.prompt_version, datatype=XSD.string)))
    g.add((run, PROV.startedAtTime, _dt(v.extraction_started_at)))
    g.add((run, PROV.used, ver))

    for c in v.clauses:
        cl = iris.clause(v.slug, v.version_no, c.position)
        g.add((cl, RDF.type, CT.Clause))
        g.add((cl, CT.inVersion, ver))
        g.add((cl, CT.clauseId, Literal(f"v{v.version_no}-c{c.position}", datatype=XSD.string)))
        g.add((cl, CT.position, Literal(c.position, datatype=XSD.integer)))
        g.add((cl, CT.clauseText, Literal(c.text, datatype=XSD.string)))
        g.add((cl, CT.clauseHash, Literal(c.clause_hash, datatype=XSD.string)))
        g.add((cl, CT.spanStart, Literal(c.span_start, datatype=XSD.integer)))
        g.add((cl, CT.spanEnd, Literal(c.span_end, datatype=XSD.integer)))
        g.add((cl, CT.confidence, Literal(Decimal(str(round(float(c.confidence), 4))), datatype=XSD.decimal)))
        g.add((cl, CT.reviewed, Literal(bool(c.reviewed))))
        g.add((cl, PROV.wasGeneratedBy, run))
        for concept in c.concepts:
            g.add((cl, CT.classifiedAs, CTC[concept]))
        if c.reviewed_by:
            op = iris.operator(c.reviewed_by[0])
            g.add((op, RDF.type, CT.Operator))
            g.add((op, RDFS.label, Literal(c.reviewed_by[1])))
            g.add((cl, CT.reviewedBy, op))
    return g


@dataclass
class AnchorData:
    service_id: int
    slug: str
    version_no: int
    doc_hash: str
    clause_root: str
    tx_hash: str
    block_time: datetime
    chain_id: int
    contract_address: str


def anchor_triples(a: AnchorData) -> Graph:
    g = Graph()
    bind(g)
    node = iris.anchor(a.slug, a.version_no)
    ver = iris.version(a.slug, a.version_no)
    g.add((node, RDF.type, CT.AnchorRecord))
    g.add((node, CT.serviceId, Literal(a.service_id, datatype=XSD.integer)))
    g.add((node, CT.versionNo, Literal(a.version_no, datatype=XSD.integer)))
    g.add((node, CT.docHash, Literal(a.doc_hash, datatype=XSD.string)))
    g.add((node, CT.clauseRoot, Literal(a.clause_root, datatype=XSD.string)))
    g.add((node, CT.txHash, Literal(a.tx_hash.lower(), datatype=XSD.string)))
    g.add((node, CT.blockTime, _dt(a.block_time)))
    g.add((node, CT.chainId, Literal(a.chain_id, datatype=XSD.integer)))
    g.add((node, CT.contractAddress, Literal(a.contract_address, datatype=XSD.string)))
    g.add((ver, CT.anchoredBy, node))
    return g


__all__ = ["ClauseData", "VersionData", "AnchorData", "build_version_graph", "anchor_triples", "service_triples", "BNode"]
