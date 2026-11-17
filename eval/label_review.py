"""Hand-check the gold labels of the evaluation set in a spreadsheet.

    python eval/label_review.py export [--predictions eval/results/predictions_<model>.json]
        writes eval/review/labels_review.csv      one row per clause, rows to check first at the top
               eval/review/concepts_reference.csv every concept id you may use, with its meaning

    open labels_review.csv in Excel / Google Sheets / LibreOffice. For each row read the clause and
    the draft labels. If they are right, just type your name in `reviewer`. If not, edit
    `final_concepts` (concept ids separated by ;) and type your name. Save as CSV.

    python eval/label_review.py import eval/review/labels_review.csv
        copies every row that has a reviewer back into eval/labelled_clauses.csv
        (gold_concepts = final_concepts, annotator = reviewer) after checking the concept ids
"""

from __future__ import annotations

import argparse
import csv
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "backend"))

from clausetrail.graph.ontology import get_ontology  # noqa: E402

GOLD = ROOT / "eval" / "labelled_clauses.csv"
OUT_DIR = ROOT / "eval" / "review"
FIELDS = [
    "check_first", "clause_id", "service", "clause_text", "draft_readable", "model_readable",
    "final_concepts", "reviewer", "notes",
]


def _ids(value: str) -> list[str]:
    return [c.strip() for c in value.replace(",", ";").split(";") if c.strip()]


def _readable(ids: list[str]) -> str:
    onto = get_ontology()
    return "; ".join(f"{onto.label(c)} ({c})" if onto.get(c) else f"UNKNOWN ({c})" for c in ids)


def export(predictions: Path | None) -> None:
    onto = get_ontology()
    rows = list(csv.DictReader(open(GOLD, newline="", encoding="utf-8")))
    preds = json.loads(predictions.read_text())["predictions"] if predictions else {}
    out = []
    for r in rows:
        draft = _ids(r["gold_concepts"])
        model = preds.get(r["clause_id"])
        differs = model is not None and {onto.top_of(c) for c in draft if onto.get(c)} != {
            onto.top_of(c) for c in model if onto.get(c)
        }
        out.append({
            "check_first": "yes" if differs else "",
            "clause_id": r["clause_id"],
            "service": r["service"],
            "clause_text": r["clause_text"],
            "draft_readable": _readable(draft),
            "model_readable": _readable(model) if model is not None else "",
            "final_concepts": ";".join(draft),
            "reviewer": "" if r.get("annotator", "") == "ai-draft" else r.get("annotator", ""),
            "notes": r.get("notes", ""),
        })
    out.sort(key=lambda x: x["check_first"] != "yes")  # disagreements first, original order otherwise
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    with open(OUT_DIR / "labels_review.csv", "w", newline="", encoding="utf-8-sig") as fh:  # BOM: Excel opens UTF-8
        w = csv.DictWriter(fh, fieldnames=FIELDS)
        w.writeheader()
        w.writerows(out)
    with open(OUT_DIR / "concepts_reference.csv", "w", newline="", encoding="utf-8-sig") as fh:
        w = csv.writer(fh)
        w.writerow(["concept_id", "label", "kind", "top_level_category", "definition", "also_called"])
        for c in sorted(onto.active(), key=lambda c: (c.kind, onto.label(c.top or c.id), c.id)):
            w.writerow([c.id, c.label, c.kind_label, onto.label(onto.top_of(c.id)), c.definition, "; ".join(c.alt_labels)])
    flagged = sum(1 for x in out if x["check_first"] == "yes")
    print(f"wrote {OUT_DIR / 'labels_review.csv'} ({len(out)} clauses, {flagged} flagged check_first)")
    print(f"wrote {OUT_DIR / 'concepts_reference.csv'} ({len(onto.active())} concepts)")


def import_(sheet: Path) -> int:
    onto = get_ontology()
    reviewed = {}
    errors = []
    for line, r in enumerate(csv.DictReader(open(sheet, newline="", encoding="utf-8-sig")), start=2):
        if not (r.get("reviewer") or "").strip():
            continue
        ids = _ids(r.get("final_concepts", ""))
        bad = [c for c in ids if (concept := onto.get(c)) is None or concept.deprecated]
        if not ids or bad or len(ids) > 4:
            errors.append(f"line {line} ({r['clause_id']}): " + (f"unknown concept ids {bad}" if bad else "needs 1-4 concept ids"))
            continue
        reviewed[r["clause_id"]] = (";".join(dict.fromkeys(ids)), r["reviewer"].strip(), r.get("notes", ""))
    if errors:
        print("not imported, fix these rows first:\n  " + "\n  ".join(errors))
        return 1
    with open(GOLD, newline="", encoding="utf-8") as fh:
        reader = csv.DictReader(fh)
        fields, rows = list(reader.fieldnames or []), list(reader)
    changed = 0
    for r in rows:
        if r["clause_id"] in reviewed:
            concepts, reviewer, notes = reviewed[r["clause_id"]]
            changed += concepts != r["gold_concepts"]
            r["gold_concepts"], r["annotator"], r["notes"] = concepts, reviewer, notes
    with open(GOLD, "w", newline="", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=fields)
        w.writeheader()
        w.writerows(rows)
    left = sum(1 for r in rows if r["annotator"] == "ai-draft")
    print(f"imported {len(reviewed)} reviewed rows ({changed} with changed labels); {left} rows still ai-draft")
    return 0


def main() -> int:
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    e = sub.add_parser("export")
    e.add_argument("--predictions", type=Path)
    i = sub.add_parser("import")
    i.add_argument("sheet", type=Path)
    args = ap.parse_args()
    if args.cmd == "export":
        export(args.predictions)
        return 0
    return import_(args.sheet)


if __name__ == "__main__":
    raise SystemExit(main())
