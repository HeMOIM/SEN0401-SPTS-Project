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
`annotator=ai-draft`. They must be checked by hand (change the annotator to your name when a row is
confirmed or corrected) before the F1 result is reported as the objective; `evaluate.py` prints a
reminder while draft rows remain.

`evaluate.py` sends the clauses to the configured LLM (`LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL`)
with the production classification prompt, maps gold and predicted concepts to their top-level
concept (`skos:broader*` → `skos:topConceptOf`) and reports precision / recall / F1 per category,
the macro F1 over the categories present in the gold labels, micro F1 and exact-match rate. Save the
predictions with `--save-predictions` to re-score later without new API calls.
