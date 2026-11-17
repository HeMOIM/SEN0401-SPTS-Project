"""Task-test helpers.

    python eval/task_test/score.py prepare      # writes the raw policy texts for the baseline condition
    python eval/task_test/score.py answers.csv  # correct / attempts per condition
"""

from __future__ import annotations

import csv
import sys
from collections import defaultdict
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
LIMIT_SECONDS = 120
TARGET = 0.75


def prepare() -> None:
    sys.path.insert(0, str(ROOT / "backend"))
    sys.path.insert(0, str(ROOT / "backend" / "tests"))
    from seed import chatterbox_texts, quickbite_texts, streamly_texts

    texts = {"chatterbox": chatterbox_texts(), "quickbite": quickbite_texts(), "streamly": streamly_texts()}
    out = HERE / "printouts"
    out.mkdir(exist_ok=True)
    for row in csv.DictReader(open(HERE / "pairs.csv", newline="", encoding="utf-8")):
        for which in ("from_version", "to_version"):
            no = int(row[which])
            (out / f"{row['pair']}_{row['service']}_v{no}.txt").write_text(texts[row["service"]][no] + "\n", encoding="utf-8")
    print(f"wrote printouts to {out}")


def score(path: Path) -> None:
    attempts: dict[str, int] = defaultdict(int)
    correct: dict[str, int] = defaultdict(int)
    for row in csv.DictReader(open(path, newline="", encoding="utf-8")):
        if not row.get("answer_pair") and not row.get("seconds"):
            continue  # not done yet
        cond = row["condition"]
        attempts[cond] += 1
        try:
            seconds = float(row["seconds"])
        except (TypeError, ValueError):
            seconds = float("inf")
        if row["answer_pair"] == row["pair"] and seconds <= LIMIT_SECONDS:
            correct[cond] += 1
    for cond in sorted(attempts):
        share = correct[cond] / attempts[cond]
        extra = f" (target >= {TARGET:.0%}: {'met' if share >= TARGET else 'NOT met'})" if cond == "clausetrail" else " (baseline)"
        print(f"{cond:12} {correct[cond]}/{attempts[cond]} correct within {LIMIT_SECONDS}s = {share:.0%}{extra}")


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "prepare":
        prepare()
    elif len(sys.argv) > 1:
        score(Path(sys.argv[1]))
    else:
        print(__doc__)
