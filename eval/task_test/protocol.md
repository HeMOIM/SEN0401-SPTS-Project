# Task test protocol (objective: ≥ 75% of test users find the main data-practice change within 2 minutes)

**Participants:** 8–10 app users (İKÜ Computer Society members), 18–30, no legal background.
**Material:** 4 prepared version pairs (`pairs.csv`). They come from the fictional demo services
(`backend/scripts/seed_demo.py`) so that nobody knows the answers from the news, and every pair
has one data-practice change fixed beforehand as its main change (`main_change` in `pairs.csv`);
any other changes in the pair act as distractors.

| Pair | Service | Versions | Main change (ground truth) |
| --- | --- | --- | --- |
| P1 | ChatterBox (messaging) | v6 → v7 | Approximate location is now shared with advertising partners |
| P2 | ChatterBox (messaging) | v4 → v5 | Messages are kept for 90 days instead of 30 |
| P3 | QuickBite (food delivery) | v1 → v2 | Precise location is now used to deliver orders |
| P4 | Streamly (video) | v1 → v2 | Viewing records are now shared with law enforcement |

**Design (within subjects, counter-balanced):** each participant does 2 pairs by reading the raw
texts side by side (baseline condition `raw`, printouts from `prepare.py`) and the other 2 pairs in
ClauseTrail (`clausetrail` condition: service page → ask "what changed?" or open the timeline). Half
of the participants start with `raw`, half with `clausetrail`; pairs rotate (Latin square in
`pairs.csv`).

**Per pair:** start the stopwatch, the participant states the main change in their own words. The
moderator ticks the matching option in `answers_template.csv` (`answer_pair` = the pair whose main
change they described, `none` if they gave up). Stop at 2 minutes. An attempt is **correct** when
the described change is the pair's main change and it took ≤ 120 seconds.

**Scoring:** `python eval/task_test/score.py answers.csv` → correct / attempts per condition. The
objective is met when the `clausetrail` share is ≥ 75% (the `raw` share is the baseline).

**Ethics / KVKK:** record only a participant code (P01…), never names; delete the sheet after the
final report.
