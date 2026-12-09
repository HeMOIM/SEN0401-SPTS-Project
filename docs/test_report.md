# ClauseTrail test report

| | |
| --- | --- |
| Date of the run | 9 December 2026, 15:21–15:31 UTC |
| Code tested | commit `0d0ed3b` (`main`); release `v1.0.0` adds only this report and its result files |
| Where | one Linux machine, Python 3.11, Node 20, Hardhat local EVM; the same steps as `.github/workflows/ci.yml` |
| Continuous integration | the CI run of the same commit passed (contract, backend with PostgreSQL, web app): [run 44324773611](https://github.com/HeMOIM/SEN0401-SPTS-Project/actions/runs/44324773611) |

## Result

| Suite | Command | Test cases | Passed | Failed | Skipped |
| --- | --- | ---: | ---: | ---: | ---: |
| Smart contract (`PolicyAnchor`) | `cd contracts && npm run gas` | 10 | 10 | 0 | 0 |
| Backend (crawler, pipeline, graph, chain, Q&A, API, demo) | `cd backend && pytest -q -rs` with a local Hardhat node | 128 | 127 | 0 | 1 |
| Web app | `cd frontend && npm test` | 150 | 150 | 0 | 0 |
| **Total** | | **288** | **287** | **0** | **1** |

The skipped case is `tests/test_postgres.py`: it needs a PostgreSQL server (`TEST_DATABASE_URL`), which this
machine does not have. It runs and passes in the CI run linked above, where PostgreSQL is a service container.

Other checks of the same run:

* **SHACL gate** (`clausetrail shacl-gate`): the ontology and its concept schemes conform; the RDF produced by the
  backend tests (3,819 triples) conforms.
* **Type check** of the web app (`tsc -b --noEmit`): no errors.
* **Production build** of the web app (`vite build`): built without errors.
* The anchoring integration tests ran against a real local chain (Hardhat node, contract deployed by the test):
  `test_worker_anchors_and_page_can_verify`, `test_contract_rejects_second_anchor_and_foreign_key`.

Machine-readable results: [`test_results/backend-junit.xml`](test_results/backend-junit.xml),
[`test_results/frontend-junit.xml`](test_results/frontend-junit.xml),
[`test_results/contracts.txt`](test_results/contracts.txt).

## The proposal's test cases

| Story | Test case in the proposal | Automated by | Result |
| --- | --- | --- | --- |
| S1 | Ask about location changes between v6 and v7 of a seeded messaging app; added location clause, version links, < 5 s | `backend/tests/test_qa.py::test_nominal_location_question`, `test_api.py::test_ask_nominal_under_five_seconds` | passed |
| S2 | Service with 4 versions: ordered by date, category tags | `test_api.py::test_service_timeline_is_ordered_and_tagged`, `test_changes.py::test_timeline_categories_for_four_versions` | passed |
| S3 | Pipeline on a 9,000-word policy: every clause has a concept and confidence, SHACL conforms, low-confidence clauses queued | `test_pipeline.py::test_9000_word_real_policy`, `test_low_confidence_clauses_go_to_review_queue_and_block_publication`, `test_concept_outside_ontology_is_retried_once_then_rejected` | passed |
| S4 | Export the change set of a pair with 5 known changes as Turtle | `test_changes.py::test_streamly_pair_has_five_known_changes_one_record_per_changed_concept`, `test_turtle_export_loads_in_rdflib_with_one_change_record_per_concept`, `test_api.py::test_compare_and_turtle_export` | passed |
| S5 | Verify an anchored version (Match) and a copy with one edited character (Mismatch) | `test_chain_integration.py::test_worker_anchors_and_page_can_verify`, `test_api.py::test_verify_data_and_text_hash`, `frontend/src/lib/verify.test.ts` | passed |
| S6 | Anchor from the registered key (event), from another address (`NotAuthorised`), twice (`AlreadyAnchored`) | `contracts/test/PolicyAnchor.test.js` (10 cases), `test_chain_integration.py::test_contract_rejects_second_anchor_and_foreign_key` | passed |
| S7 | Add an agreed service and a non-agreed one (refused) | `test_registry.py::test_adding_agreed_service_uses_agreed_urls`, `test_service_not_on_agreed_list_is_refused`, `test_api.py::test_adding_services` | passed |
| S8 | Contacts question on a pair without contact clauses ("No supported change found"); every sentence of 20 answers cited | `test_qa.py::test_absent_contacts_question`, `test_twenty_sample_answers_every_sentence_cited`, `test_unsupported_drafts_are_replaced` | passed |

The proposal's boundary scenario (a changed date in the footer must not create a new version) is
`test_crawler.py::test_footer_date_change_hashes_the_same` (passed).

## Backend test cases per file

| File | Cases | | File | Cases |
| --- | ---: | --- | --- | ---: |
| `test_anchor.py` | 7 | | `test_locate.py` | 5 |
| `test_api.py` | 14 | | `test_merkle.py` | 13 |
| `test_chain_integration.py` | 2 | | `test_pipeline.py` | 8 |
| `test_changes.py` | 5 | | `test_postgres.py` | 1 (skipped here, passes in CI) |
| `test_competency_questions.py` | 18 | | `test_qa.py` | 14 |
| `test_crawler.py` | 9 | | `test_registry.py` | 5 |
| `test_demo.py` | 15 | | `test_shacl_gate.py` | 4 |
| `test_llm.py` | 8 | | | |

## What these tests do not cover

The measured objectives that need people (hand-checked classification labels, the task test with users, the
review of 50 answers) are reported in the project submission, not here. The backend tests use a deterministic
stand-in for the LLM; the classifier's accuracy with the real model is measured separately by
`eval/evaluate.py` (see `eval/README.md`).

## Reproduce

```bash
cd contracts && npm ci && npm run gas
cd contracts && npx hardhat node &          # local chain for the integration tests
cd backend && pip install -e ".[dev]" && HARDHAT_RPC_URL=http://127.0.0.1:8545 pytest -q -rs
cd backend && clausetrail shacl-gate
cd frontend && npm ci && npm test && npx tsc -b --noEmit && npm run build
```
