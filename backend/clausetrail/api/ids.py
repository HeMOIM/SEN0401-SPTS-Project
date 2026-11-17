"""Dereferenceable IRIs with content negotiation.

``GET /id/<path>`` answers for ``PUBLIC_BASE_IRI + <path>``: Turtle, JSON-LD,
N-Triples or RDF/XML depending on the Accept header, and a 303 redirect to the
matching web-app page for browsers. ``/ontology`` serves the ontology the same way.
"""

from __future__ import annotations

import re

from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.responses import RedirectResponse, Response
from rdflib import BNode, Graph, URIRef

from ..config import Settings
from ..graph.namespaces import bind, iris
from ..graph.ontology import get_ontology
from ..graph.store import GraphStore
from .deps import graph_store, settings_dep

router = APIRouter(tags=["identifiers"])

FORMATS = [
    ("text/turtle", "turtle"),
    ("application/ld+json", "json-ld"),
    ("application/n-triples", "nt"),
    ("application/rdf+xml", "xml"),
]


def negotiate(accept: str) -> str | None:
    """Return an RDF media type, or None when the client prefers HTML."""
    accept = (accept or "").lower()
    if not accept or accept.strip() == "*/*":
        return "text/turtle"
    best, best_q = None, -1.0
    for part in accept.split(","):
        bits = [b.strip() for b in part.split(";")]
        media = bits[0]
        q = 1.0
        for b in bits[1:]:
            if b.startswith("q="):
                try:
                    q = float(b[2:])
                except ValueError:
                    q = 0.0
        candidates = [m for m, _ in FORMATS] + ["text/html"]
        if media in candidates and q > best_q:
            best, best_q = media, q
        elif media == "application/json" and q > best_q:
            best, best_q = "application/ld+json", q
    if best == "text/html":
        return None
    return best or "text/turtle"


def _serialise(graph: Graph, media: str) -> Response:
    fmt = dict(FORMATS)[media]
    body = graph.serialize(format=fmt)
    return Response(body, media_type=media, headers={"Vary": "Accept", "Link": '<https://w3id.org/clausetrail/ontology>; rel="describedby"'})


def describe(store: GraphStore, iri: URIRef) -> Graph:
    """Concise bounded description: triples about the IRI (blank nodes followed)."""
    store.refresh()
    out = Graph()
    bind(out)
    stack = [iri]
    seen = set()
    while stack:
        node = stack.pop()
        if node in seen:
            continue
        seen.add(node)
        for s, p, o in store.ds.triples((node, None, None)):
            out.add((s, p, o))
            if isinstance(o, BNode):
                stack.append(o)
    # things that point at it (e.g. clauses of a version) are listed by reference
    for s, p, _ in store.ds.triples((None, None, iri)):
        if isinstance(s, URIRef):
            out.add((s, p, iri))
    return out


def _html_target(settings: Settings, path: str) -> str:
    app = settings.web_app_url.rstrip("/")
    m = re.match(r"service/([^/]+)(?:/version/(\d+))?", path)
    if m and m.group(2):
        return f"{app}/verify?service={m.group(1)}&version={m.group(2)}"
    if m:
        return f"{app}/service/{m.group(1)}"
    return app


@router.get("/id/{path:path}")
def resolve(path: str, request: Request, store: GraphStore = Depends(graph_store), settings: Settings = Depends(settings_dep)):
    iri = URIRef(iris.base + path)
    media = negotiate(request.headers.get("accept", ""))
    if media is None:
        return RedirectResponse(_html_target(settings, path), status_code=status.HTTP_303_SEE_OTHER)
    graph = describe(store, iri)
    if not any(True for _ in graph.triples((iri, None, None))):
        raise HTTPException(status.HTTP_404_NOT_FOUND, f"nothing is known about {iri}")
    return _serialise(graph, media)


@router.get("/ontology")
def ontology(request: Request):
    media = negotiate(request.headers.get("accept", "")) or "text/turtle"
    return _serialise(get_ontology().graph, media)


@router.get("/ontology/shapes")
def shapes(request: Request):
    media = negotiate(request.headers.get("accept", "")) or "text/turtle"
    return _serialise(get_ontology().shapes, media)
