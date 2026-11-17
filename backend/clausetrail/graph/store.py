"""RDF graph store: an RDFLib Dataset with one named graph per published version.

The dataset is persisted as N-Quads (fast to write and parse; export TriG with the CLI). Writers (API and worker processes) take a file
lock and reload the file if another process changed it, so both see the same graph.
"""

from __future__ import annotations

import fcntl
import os
import threading
from contextlib import contextmanager
from pathlib import Path
from typing import Iterable, Iterator

from rdflib import Dataset, Graph, URIRef

from ..config import get_settings
from .namespaces import bind, iris
from .ontology import get_ontology


class GraphStore:
    def __init__(self, path: Path) -> None:
        self.path = Path(path)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.RLock()
        self._mtime: float | None = None
        self.ds = self._new_dataset()
        self._load()

    @staticmethod
    def _new_dataset() -> Dataset:
        ds = Dataset(default_union=True)
        bind(ds)
        return ds

    # ------------------------------------------------------------------ io
    def _load(self) -> None:
        ds = self._new_dataset()
        if self.path.exists() and self.path.stat().st_size > 0:
            ds.parse(self.path, format="nquads")
            self._mtime = self.path.stat().st_mtime
        self.ds = ds
        self._ensure_ontology()

    def _ensure_ontology(self) -> None:
        g = self.ds.graph(URIRef(iris.base + "graph/ontology"))
        if len(g) == 0:
            for t in get_ontology().graph:
                g.add(t)

    def refresh(self) -> None:
        with self._lock:
            if self.path.exists():
                mtime = self.path.stat().st_mtime
                if self._mtime is None or mtime != self._mtime:
                    self._load()

    def save(self) -> None:
        tmp = self.path.with_suffix(".tmp")
        with self._lock:
            self.ds.serialize(destination=str(tmp), format="nquads")
            os.replace(tmp, self.path)
            self._mtime = self.path.stat().st_mtime

    @contextmanager
    def transaction(self) -> Iterator["GraphStore"]:
        lock_path = self.path.with_suffix(".lock")
        with self._lock, open(lock_path, "a") as lock_fh:
            fcntl.flock(lock_fh, fcntl.LOCK_EX)
            try:
                self.refresh()
                yield self
                self.save()
            finally:
                fcntl.flock(lock_fh, fcntl.LOCK_UN)

    # --------------------------------------------------------------- graphs
    def graph(self, iri: URIRef) -> Graph:
        return self.ds.graph(iri)

    def has_graph(self, iri: URIRef) -> bool:
        return len(self.ds.graph(iri)) > 0

    def replace_graph(self, iri: URIRef, content: Graph) -> None:
        g = self.ds.graph(iri)
        g.remove((None, None, None))
        for t in content:
            g.add(t)

    def add_to_graph(self, iri: URIRef, content: Iterable) -> None:
        g = self.ds.graph(iri)
        for t in content:
            g.add(t)

    def union(self, *graph_iris: URIRef, with_ontology: bool = False) -> Graph:
        """A plain Graph with the triples of the given named graphs (fast local SPARQL)."""
        out = Graph()
        bind(out)
        for gi in graph_iris:
            for t in self.ds.graph(gi):
                out.add(t)
        if with_ontology:
            for t in self.ds.graph(URIRef(iris.base + "graph/ontology")):
                out.add(t)
        return out

    def query(self, sparql: str, **kwargs):
        self.refresh()
        return self.ds.query(sparql, **kwargs)

    def triples_count(self) -> int:
        return sum(1 for _ in self.ds.quads((None, None, None, None)))


_stores: dict[str, GraphStore] = {}


def get_store() -> GraphStore:
    path = str(get_settings().graph_path)
    if path not in _stores:
        _stores[path] = GraphStore(Path(path))
    store = _stores[path]
    store.refresh()
    return store


def reset_store_cache() -> None:
    _stores.clear()
