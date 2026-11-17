# Evaluation

Scripts that measure the proposal's objectives.

| Objective | How | Script |
| --- | --- | --- |
| Clause classification macro F1 ≥ 0.75 over the top-level ontology categories | LLM labels vs. the labelled set | `python eval/evaluate.py` |
| ≤ 5% of answers contain a statement not backed by a cited clause | 50 sampled answers reviewed by hand, 15 re-checked by a volunteer; baseline = LLM drafts before the citation check | `python eval/answer_review.py sample` / `score` |
| ≥ 75% of test users find the main change within 2 minutes | task test with 8–10 users on 4 prepared pairs, baseline = raw texts | `eval/task_test/` |
| 100% of published versions have a verifiable anchor | SPARQL count + re-check on chain | `clausetrail objectives --check-chain` |
| 0 tracked services outside the agreed list | services table vs. `services_agreed.csv` | `clausetrail objectives` |

## Labelled set

`labelled_clauses.csv` holds 175 clauses, 25 from each of 7 privacy policies (WhatsApp, TikTok,
Snapchat, X, Spotify, Discord, Telegram) captured on 2026-11-17, copied verbatim from the pages.
Columns: `clause_id, service, policy_url, retrieved_on, clause_text, gold_concepts (; separated
concept ids from ontology/concepts.ttl), annotator, notes`. Per-category counts are in
`labelled_clauses.stats.txt`.

**Status of the labels:** the gold labels were drafted with AI assistance and are marked
`annotator=ai-draft`. They must be checked by hand before the F1 result is reported as the
objective; `evaluate.py` prints a reminder while draft rows remain. To check them in a spreadsheet:

```bash
python eval/label_review.py export --predictions eval/results/predictions_gpt-oss-120b.json
#   -> eval/review/labels_review.csv (rows where the model and the draft disagree come first)
#   -> eval/review/concepts_reference.csv (every concept id with its meaning)
# open labels_review.csv, fix `final_concepts` where needed, type your name in `reviewer`, save as CSV
python eval/label_review.py import eval/review/labels_review.csv
python eval/evaluate.py --out eval/results/f1_<model>.json        # re-measure
```

## Results so far

| Date | Model | Gold labels | Macro F1 | Micro F1 | Exact match |
| --- | --- | --- | --- | --- | --- |
| 2026-11-17 | `openai/gpt-oss-120b` on Groq, reasoning effort low, prompt v1 | 175 AI-draft (not yet hand-checked) | **0.704** | 0.699 | 32.6% |

Precision is higher than recall in most categories: the model gives fewer concepts per clause than
the draft labels. The ≥ 0.75 objective is **not met yet** and cannot be claimed until the labels
are hand-checked. Full report: `eval/results/f1_gpt-oss-120b.json`.

`evaluate.py` sends the clauses to the configured LLM (`LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL`)
with the production classification prompt, maps gold and predicted concepts to their top-level
concept (`skos:broader*` → `skos:topConceptOf`) and reports precision / recall / F1 per category,
the macro F1 over the categories present in the gold labels, micro F1 and exact-match rate. Save the
predictions with `--save-predictions` to re-score later without new API calls.
