"""Command-line tools for operators and CI.

    clausetrail init-db
    clausetrail add-agreed-services            # add every service on services_agreed.csv
    clausetrail create-operator "Name" [--role operator]
    clausetrail crawl [--service slug]
    clausetrail process
    clausetrail anchor
    clausetrail purge-questions
    clausetrail shacl-gate [files...]           # CI gate: ontology + produced RDF must conform
    clausetrail export-graph out.trig
    clausetrail objectives                      # measurable objectives that the system can compute
    clausetrail sparql query.rq
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from sqlalchemy import func, select


def _session():
    from .db import init_db, session_scope

    init_db()
    return session_scope()


def cmd_init_db(args) -> int:
    from .db import init_db

    init_db()
    print("database ready")
    return 0


def cmd_add_agreed(args) -> int:
    from .registry import add_service, load_agreed

    with _session() as session:
        for slug in load_agreed():
            s = add_service(session, slug)
            print(f"tracking {s.name} ({s.slug}): {', '.join(s.policy_urls)}")
    return 0


def cmd_create_operator(args) -> int:
    from .api.deps import hash_token, new_token
    from .models import Operator

    token = new_token()
    with _session() as session:
        op = Operator(name=args.name, role=args.role, token_hash=hash_token(token))
        session.add(op)
        session.flush()
        print(f"operator #{op.id} {op.name} ({op.role})")
    print(f"token (shown once, keep it secret): {token}")
    return 0


def cmd_crawl(args) -> int:
    from .crawler.capture import crawl_all, crawl_service
    from .crawler.fetch import Fetcher
    from .models import Service

    with _session() as session:
        fetcher = Fetcher()
        if args.service:
            service = session.scalar(select(Service).where(Service.slug == args.service))
            if service is None:
                print(f"unknown service {args.service}", file=sys.stderr)
                return 1
            outcomes = [crawl_service(session, service, fetcher, trigger="manual")]
        else:
            outcomes = crawl_all(session, fetcher)
        for o in outcomes:
            print(o.run.log.strip())
    return 0


def cmd_process(args) -> int:
    from .worker import run_pipeline

    run_pipeline()
    return 0


def cmd_anchor(args) -> int:
    from .worker import run_anchoring_job

    run_anchoring_job()
    return 0


def cmd_purge(args) -> int:
    from .qa.answer import purge_old_questions

    with _session() as session:
        print(f"deleted {purge_old_questions(session)} question(s)")
    return 0


def cmd_shacl_gate(args) -> int:
    from rdflib import Dataset, Graph

    from .graph.validate import validate_graph

    failures = 0
    res = validate_graph(Graph(), check_ontology=True)
    print(f"ontology + concept schemes: conforms={res.conforms}")
    if not res.conforms:
        print(res.report)
        failures += 1
    for f in args.files:
        path = Path(f)
        if path.suffix in {".trig", ".nq"}:
            ds = Dataset()
            ds.parse(path, format="trig" if path.suffix == ".trig" else "nquads")
            data = Graph()
            for s, p, o, _ in ds.quads((None, None, None, None)):
                data.add((s, p, o))
        else:
            data = Graph().parse(path)
        res = validate_graph(data, check_ontology=True)
        print(f"{f}: {len(data)} triples, conforms={res.conforms}")
        if not res.conforms:
            print(res.report[:5000])
            failures += 1
    return 1 if failures else 0


def cmd_export_graph(args) -> int:
    from .graph.store import get_store

    store = get_store()
    store.ds.serialize(destination=args.out, format="trig")
    print(f"wrote {args.out} ({store.triples_count()} quads)")
    return 0


def cmd_sparql(args) -> int:
    from .graph.store import get_store

    query = Path(args.query).read_text()
    for row in get_store().query(query):
        print("\t".join("" if v is None else str(v) for v in row))
    return 0


COUNT_ANCHORED = """
PREFIX ct: <https://w3id.org/clausetrail/ontology#>
SELECT (COUNT(DISTINCT ?v) AS ?published) (COUNT(DISTINCT ?anchored) AS ?withTx) WHERE {
    ?v a ct:PolicyVersion ; ct:status ct:Published .
    OPTIONAL { ?v ct:anchoredBy ?a . ?a ct:txHash ?tx . BIND(?v AS ?anchored) }
}
"""


def cmd_objectives(args) -> int:
    from .graph.store import get_store
    from .models import Question
    from .registry import services_outside_agreed

    report: dict = {}
    with _session() as session:
        outside = services_outside_agreed(session)
        report["servicesOutsideAgreedList"] = {"count": len(outside), "slugs": outside, "target": 0}

        row = next(iter(get_store().query(COUNT_ANCHORED)))
        published, with_tx = int(row[0]), int(row[1])
        anchors = {"publishedVersions": published, "withAnchorTx": with_tx, "share": (with_tx / published) if published else None, "target": 1.0}
        if args.check_chain:
            from .chain.anchor import Web3ChainClient, verify_published

            rows = verify_published(session, Web3ChainClient())
            anchors["verifiedOnChain"] = sum(1 for r in rows if r["match"])
            anchors["mismatches"] = [r for r in rows if not r["match"]]
            anchors["share"] = (anchors["verifiedOnChain"] / published) if published else None
        report["versionsWithVerifiableAnchor"] = anchors

        total = session.scalar(select(func.count()).select_from(Question)) or 0
        unsupported = session.scalar(select(func.count()).select_from(Question).where(Question.supported.is_(False))) or 0
        report["answers"] = {
            "stored": total,
            "replacedByNoSupportedChange": unsupported,
            "note": "the share of answers with an unsupported statement is judged by people: run eval/answer_review.py",
        }
    print(json.dumps(report, indent=2))
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="clausetrail")
    sub = parser.add_subparsers(dest="cmd", required=True)
    sub.add_parser("init-db").set_defaults(fn=cmd_init_db)
    sub.add_parser("add-agreed-services").set_defaults(fn=cmd_add_agreed)
    p = sub.add_parser("create-operator")
    p.add_argument("name")
    p.add_argument("--role", default="operator")
    p.set_defaults(fn=cmd_create_operator)
    p = sub.add_parser("crawl")
    p.add_argument("--service")
    p.set_defaults(fn=cmd_crawl)
    sub.add_parser("process").set_defaults(fn=cmd_process)
    sub.add_parser("anchor").set_defaults(fn=cmd_anchor)
    sub.add_parser("purge-questions").set_defaults(fn=cmd_purge)
    p = sub.add_parser("shacl-gate")
    p.add_argument("files", nargs="*")
    p.set_defaults(fn=cmd_shacl_gate)
    p = sub.add_parser("export-graph")
    p.add_argument("out")
    p.set_defaults(fn=cmd_export_graph)
    p = sub.add_parser("sparql")
    p.add_argument("query")
    p.set_defaults(fn=cmd_sparql)
    p = sub.add_parser("objectives")
    p.add_argument("--check-chain", action="store_true", help="re-check every anchored hash with PolicyAnchor.getAnchor()")
    p.set_defaults(fn=cmd_objectives)
    args = parser.parse_args(argv)
    return args.fn(args)


if __name__ == "__main__":
    raise SystemExit(main())
