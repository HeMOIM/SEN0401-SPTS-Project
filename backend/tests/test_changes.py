"""Change engine (SPARQL), Turtle export and the version timeline."""

from __future__ import annotations

from rdflib import Graph
from rdflib.namespace import RDF

from clausetrail.graph.changes import changed_categories, compute_changes, export_change_set, items_from_change_graph
from clausetrail.graph.namespaces import CT, CTC, iris
from clausetrail.graph.validate import validate_graph

from seed import seed_service, streamly_texts


def test_streamly_pair_has_five_known_changes_one_record_per_changed_concept(session, store, llm):
    seed_service(session, store, llm, "streamly", streamly_texts())
    pair = store.union(iris.version_graph("streamly", 1), iris.version_graph("streamly", 2))
    items = compute_changes(pair, "streamly", 1, 2)

    summary = sorted((i.concept, i.change_type) for i in items)
    assert summary == [
        ("Age", "removed"),
        ("CookiesAndTrackers", "added"),
        ("FixedPeriod", "modified"),
        ("LawEnforcement", "added"),
        ("ThirdPartySharing", "removed"),
    ]
    modified = next(i for i in items if i.change_type == "modified")
    assert "30 days" in modified.old.text and "60 days" in modified.new.text

    # the stored change records match and conform to the shapes
    stored = store.graph(iris.changes_graph("streamly"))
    assert len(set(stored.subjects(RDF.type, CT.ChangeRecord))) == 5
    assert validate_graph(stored + pair).conforms


def test_turtle_export_loads_in_rdflib_with_one_change_record_per_concept(session, store, llm):
    seed_service(session, store, llm, "streamly", streamly_texts())
    pair = store.union(iris.version_graph("streamly", 1), iris.version_graph("streamly", 2))
    items = compute_changes(pair, "streamly", 1, 2)
    ttl = export_change_set(items, "streamly", "Streamly", 1, 2, pair).serialize(format="turtle")

    g = Graph().parse(data=ttl, format="turtle")
    records = list(g.subjects(RDF.type, CT.ChangeRecord))
    concepts = [g.value(r, CT.concept) for r in records]
    assert len(records) == 5 and len(set(concepts)) == 5
    for r in records:
        for prop in (CT.oldClause, CT.newClause):
            cl = g.value(r, prop)
            if cl is not None:
                assert g.value(cl, CT.clauseText) is not None and g.value(cl, CT.clauseId) is not None
    assert (CTC.LawEnforcement, None, None) in g


def test_unchanged_text_never_counts_as_change_even_if_relabelled(session, store, llm):
    from fakes import FakeLLM

    seed_service(session, store, llm, "streamly", {1: streamly_texts()[1]})
    relabel = FakeLLM(overrides={"date of birth": (["Age", "Demographics"], 0.95)})
    from seed import insert_version
    from clausetrail.pipeline.process import process_version
    from clausetrail.models import Service

    svc = session.get(Service, 103)
    v2 = insert_version(session, svc, 2, streamly_texts()[1] + "\nWe use cookies to remember you.", __import__("datetime").datetime(2026, 3, 1))
    process_version(session, v2, relabel, store)
    pair = store.union(iris.version_graph("streamly", 1), iris.version_graph("streamly", 2))
    items = compute_changes(pair, "streamly", 1, 2)
    assert [(i.concept, i.change_type) for i in items] == [("CookiesAndTrackers", "added")]


def test_timeline_categories_for_four_versions(chatterbox, session, store):
    expected = {
        4: set(),
        5: {"Fixed retention period", "Messages and communications"},
        6: {"Demographics"},
        7: {"Location", "Third-party sharing", "Advertising", "Fixed retention period", "Messages and communications", "Contact details"},
    }
    changes = store.graph(iris.changes_graph("chatterbox"))
    for no, cats in expected.items():
        if no == 4:
            continue
        vg = store.union(iris.version_graph("chatterbox", no - 1), iris.version_graph("chatterbox", no))
        items = items_from_change_graph(changes, vg, "chatterbox", no)
        assert {c["label"] for c in changed_categories(items)} == cats, no


def test_v7_location_clause_is_clause_41(chatterbox, store):
    g = store.graph(iris.version_graph("chatterbox", 7))
    cl = iris.clause("chatterbox", 7, 41)
    assert "approximate location" in str(g.value(cl, CT.clauseText))
    assert {str(c).split("/")[-1] for c in g.objects(cl, CT.classifiedAs)} == {"ApproximateLocation", "AdvertisingPartners", "PersonalisedAdvertising"}
