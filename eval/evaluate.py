"""Clause classification accuracy on the labelled evaluation set (objective: macro F1 >= 0.75).

Runs the production classifier (same prompt, model and temperature as the pipeline) on every
clause of eval/labelled_clauses.csv, maps gold and predicted concepts to their top-level ontology
category (skos:broader* up to skos:topConceptOf) and reports per-category precision/recall/F1 and
the macro F1 over the top-level categories that occur in the gold labels.

    python eval/evaluate.py                       # uses LLM_* settings from .env
    python eval/evaluate.py --save-predictions eval/results/preds.json
    python eval/evaluate.py --predictions eval/results/preds.json   # re-score without calling the LLM
"""

from __future__ import annotations

import argparse
import csv
import json
import sys
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "backend"))

from clausetrail.graph.ontology import get_ontology  # noqa: E402

TARGET = 0.75


def load_gold(path: Path) -> list[dict]:
    with open(path, newline="", encoding="utf-8") as fh:
        rows = list(csv.DictReader(fh))
    for r in rows:
        r["gold"] = [c for c in r["gold_concepts"].split(";") if c]
    return rows


def predict(rows: list[dict], batch: int = 20) -> tuple[dict[str, list[str]], str]:
    from clausetrail.pipeline.extract import ClauseDraft, classify
    from clausetrail.pipeline.llm import OpenAICompatibleLLM

    llm = OpenAICompatibleLLM()
    drafts = [ClauseDraft(text=r["clause_text"], span_start=0, span_end=len(r["clause_text"])) for r in rows]
    for i in range(0, len(drafts), batch):
        classify(drafts[i : i + batch], llm, session=None, use_cache=False)
        print(f"classified {min(i + batch, len(drafts))}/{len(drafts)}", file=sys.stderr)
    return {r["clause_id"]: d.concepts for r, d in zip(rows, drafts)}, llm.models_used()


def to_top(ids: list[str]) -> set[str]:
    onto = get_ontology()
    out = set()
    for cid in ids:
        out.add(onto.top_of(cid) if onto.get(cid) else f"UNKNOWN:{cid}")
    return out


def score(rows: list[dict], preds: dict[str, list[str]]) -> dict:
    tp, fp, fn = Counter(), Counter(), Counter()
    exact = 0
    for r in rows:
        gold = to_top(r["gold"])
        pred = to_top(preds.get(r["clause_id"], []))
        exact += gold == pred
        for c in gold & pred:
            tp[c] += 1
        for c in pred - gold:
            fp[c] += 1
        for c in gold - pred:
            fn[c] += 1

    onto = get_ontology()
    categories = sorted({c for c in tp} | {c for c in fn})  # categories present in the gold labels
    per = {}
    for c in categories:
        p = tp[c] / (tp[c] + fp[c]) if tp[c] + fp[c] else 0.0
        rc = tp[c] / (tp[c] + fn[c]) if tp[c] + fn[c] else 0.0
        f1 = 2 * p * rc / (p + rc) if p + rc else 0.0
        concept = onto.get(c)
        per[c] = {
            "label": concept.label if concept else c,
            "kind": concept.kind if concept else "",
            "support": tp[c] + fn[c],
            "precision": round(p, 4),
            "recall": round(rc, 4),
            "f1": round(f1, 4),
        }
    macro = sum(v["f1"] for v in per.values()) / len(per) if per else 0.0
    all_tp, all_fp, all_fn = sum(tp.values()), sum(fp.values()), sum(fn.values())
    micro_p = all_tp / (all_tp + all_fp) if all_tp + all_fp else 0.0
    micro_r = all_tp / (all_tp + all_fn) if all_tp + all_fn else 0.0
    micro = 2 * micro_p * micro_r / (micro_p + micro_r) if micro_p + micro_r else 0.0
    by_kind: dict[str, list[float]] = {}
    for v in per.values():
        by_kind.setdefault(v["kind"], []).append(v["f1"])
    return {
        "clauses": len(rows),
        "categories": len(per),
        "macroF1": round(macro, 4),
        "microF1": round(micro, 4),
        "exactMatchRate": round(exact / len(rows), 4) if rows else 0.0,
        "macroF1ByKind": {k: round(sum(v) / len(v), 4) for k, v in sorted(by_kind.items())},
        "unknownPredictions": sorted(c for c in fp if c.startswith("UNKNOWN:")),
        "perCategory": per,
        "target": TARGET,
        "meetsTarget": macro >= TARGET,
    }


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--gold", default=str(ROOT / "eval" / "labelled_clauses.csv"))
    ap.add_argument("--predictions", help="score saved predictions instead of calling the LLM")
    ap.add_argument("--save-predictions", help="write the LLM predictions to this JSON file")
    ap.add_argument("--out", help="write the full report as JSON")
    args = ap.parse_args()

    rows = load_gold(Path(args.gold))
    if args.predictions:
        saved = json.loads(Path(args.predictions).read_text())
        preds, model = saved["predictions"], saved.get("model", "?")
    else:
        preds, model = predict(rows)
        if args.save_predictions:
            from clausetrail.pipeline.llm import PROMPT_VERSION

            Path(args.save_predictions).parent.mkdir(parents=True, exist_ok=True)
            Path(args.save_predictions).write_text(json.dumps({"model": model, "promptVersion": PROMPT_VERSION, "predictions": preds}, indent=1))

    report = score(rows, preds)
    report["model"] = model
    report["evaluatedAt"] = datetime.now(timezone.utc).isoformat()
    annotators = Counter(r.get("annotator", "") for r in rows)
    report["goldAnnotators"] = dict(annotators)

    print(f"model {model}: {report['clauses']} clauses, {report['categories']} top-level categories")
    print(f"{'category':38} {'kind':13} {'supp':>4} {'P':>6} {'R':>6} {'F1':>6}")
    for c, v in sorted(report["perCategory"].items(), key=lambda kv: (kv[1]["kind"], -kv[1]["support"])):
        print(f"{v['label'][:38]:38} {v['kind'][:13]:13} {v['support']:>4} {v['precision']:>6.2f} {v['recall']:>6.2f} {v['f1']:>6.2f}")
    print(f"macro F1 {report['macroF1']:.3f} (target >= {TARGET}) | micro F1 {report['microF1']:.3f} | exact match {report['exactMatchRate']:.2%}")
    if annotators.get("ai-draft"):
        print(f"note: {annotators['ai-draft']} gold rows are still marked ai-draft; confirm them by hand before reporting the objective")
    if args.out:
        Path(args.out).parent.mkdir(parents=True, exist_ok=True)
        Path(args.out).write_text(json.dumps(report, indent=1))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
