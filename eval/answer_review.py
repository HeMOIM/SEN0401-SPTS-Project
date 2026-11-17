"""Answer review (objective: <= 5% of answers contain a statement not supported by a cited clause).

1. `python eval/answer_review.py sample` draws 50 stored answers at random and writes a review sheet
   (eval/review/answers_<date>.csv) with, for each answer, the LLM draft before the citation check
   (the baseline: unrestricted LLM answers), the final answer shown to the user, and the text of
   every cited clause. 15 rows are flagged for the volunteer's re-check.
2. Reviewers fill `draft_unsupported` and `final_unsupported` with y/n (a statement is unsupported
   when no cited clause says it, or it gives a legal judgement) and their name.
3. `python eval/answer_review.py score eval/review/answers_<date>.csv [volunteer.csv]` prints the
   baseline and final shares and the agreement on the re-checked rows.
"""

from __future__ import annotations

import argparse
import csv
import random
import re
import sys
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "backend"))

FIELDS = [
    "question_id", "service", "question", "since", "versions", "draft_answer", "final_answer",
    "cited_clauses", "recheck_by_volunteer", "draft_unsupported", "final_unsupported", "reviewer", "notes",
]
TARGET = 0.05


def sample(n: int, recheck: int, seed: int, out: Path) -> None:
    from sqlalchemy import select

    from clausetrail.db import session_scope
    from clausetrail.models import Clause, PolicyVersion, Question, Service

    with session_scope() as session:
        questions = list(session.scalars(select(Question).where(Question.draft_text != "")))
        if len(questions) < n:
            print(f"only {len(questions)} answered questions stored; sampling all of them", file=sys.stderr)
        rng = random.Random(seed)
        picked = rng.sample(questions, min(n, len(questions)))
        recheck_ids = {q.id for q in rng.sample(picked, min(recheck, len(picked)))}
        rows = []
        for q in picked:
            service = session.get(Service, q.service_id)
            cited = []
            for cid in sorted(set(re.findall(r"v\d+-c\d+", q.draft_text + " " + q.answer_text))):
                vno, pos = (int(x[1:]) for x in cid.split("-"))
                clause = session.scalar(
                    select(Clause).join(PolicyVersion).where(
                        PolicyVersion.service_id == q.service_id, PolicyVersion.version_no == vno, Clause.position == pos
                    )
                )
                cited.append(f"[{cid}] {clause.text if clause else '(no such clause)'}")
            rows.append({
                "question_id": q.id,
                "service": service.slug if service else q.service_id,
                "question": q.text,
                "since": q.since_date.isoformat() if q.since_date else "",
                "versions": f"v{q.from_version_no} -> v{q.to_version_no}" if q.to_version_no else "",
                "draft_answer": q.draft_text,
                "final_answer": q.answer_text,
                "cited_clauses": "\n".join(cited),
                "recheck_by_volunteer": "yes" if q.id in recheck_ids else "",
                "draft_unsupported": "",
                "final_unsupported": "",
                "reviewer": "",
                "notes": "",
            })
    out.parent.mkdir(parents=True, exist_ok=True)
    with open(out, "w", newline="", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=FIELDS)
        w.writeheader()
        w.writerows(rows)
    print(f"wrote {len(rows)} answers to {out} ({len(recheck_ids)} flagged for the volunteer)")


def _yes(v: str) -> bool | None:
    v = (v or "").strip().lower()
    if v in {"y", "yes", "1", "true"}:
        return True
    if v in {"n", "no", "0", "false"}:
        return False
    return None


def score(sheet: Path, volunteer: Path | None) -> None:
    rows = list(csv.DictReader(open(sheet, newline="", encoding="utf-8")))
    for col, label in (("draft_unsupported", "baseline (LLM draft, before citation check)"), ("final_unsupported", "final answers")):
        judged = [_yes(r[col]) for r in rows]
        judged = [j for j in judged if j is not None]
        share = sum(judged) / len(judged) if judged else float("nan")
        note = f" target <= {TARGET:.0%}: {'met' if share <= TARGET else 'NOT met'}" if col == "final_unsupported" and judged else ""
        print(f"{label}: {sum(judged)}/{len(judged)} with an unsupported statement = {share:.1%}{note}")
    if volunteer:
        vrows = {r["question_id"]: r for r in csv.DictReader(open(volunteer, newline="", encoding="utf-8"))}
        pairs = [(_yes(r["final_unsupported"]), _yes(vrows[r["question_id"]]["final_unsupported"])) for r in rows if r["question_id"] in vrows]
        pairs = [(a, b) for a, b in pairs if a is not None and b is not None]
        if pairs:
            agree = sum(a == b for a, b in pairs) / len(pairs)
            print(f"volunteer re-check: {len(pairs)} answers, agreement {agree:.0%}")


def main() -> int:
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("sample")
    s.add_argument("--n", type=int, default=50)
    s.add_argument("--recheck", type=int, default=15)
    s.add_argument("--seed", type=int, default=2026)
    s.add_argument("--out", default=str(ROOT / "eval" / "review" / f"answers_{date.today().isoformat()}.csv"))
    c = sub.add_parser("score")
    c.add_argument("sheet")
    c.add_argument("volunteer", nargs="?")
    args = ap.parse_args()
    if args.cmd == "sample":
        sample(args.n, args.recheck, args.seed, Path(args.out))
    else:
        score(Path(args.sheet), Path(args.volunteer) if args.volunteer else None)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
