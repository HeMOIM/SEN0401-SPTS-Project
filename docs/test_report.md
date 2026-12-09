# ClauseTrail test report

| | |
| --- | --- |
| Date of the runs | 9 December 2026 |
| Code tested | release `v1.0.1` (commit noted per run below); `v1.0.1` = `v1.0.0` + one web-app fix found by these runs |
| Where | one Linux machine, Python 3.11, Node 20, PostgreSQL 16.2, Hardhat local EVM; the same steps as `.github/workflows/ci.yml` |
| Continuous integration | every push runs the same suites on GitHub Actions, PostgreSQL as a service container: [runs](https://github.com/HeMOIM/SEN0401-SPTS-Project/actions/workflows/ci.yml) |

## Result: automated test suites

| Suite | Command | Test cases | Passed | Failed | Skipped |
| --- | --- | ---: | ---: | ---: | ---: |
| Smart contract (`PolicyAnchor`) | `cd contracts && npm run gas` | 10 | 10 | 0 | 0 |
| Backend (crawler, pipeline, graph, chain, Q&A, API, demo, PostgreSQL) | `cd backend && pytest -q -rs` with a local Hardhat node and `TEST_DATABASE_URL` on PostgreSQL 16 | 128 | 128 | 0 | 0 |
| Web app | `cd frontend && npm test` | 150 | 150 | 0 | 0 |
| **Total** | | **288** | **288** | **0** | **0** |

Nothing was skipped: the PostgreSQL case (`tests/test_postgres.py`) ran against a local PostgreSQL 16.2 server and
the two anchoring integration cases ran against a real local chain (Hardhat node, contract deployed by the test).

Other checks:

* **SHACL gate** (`clausetrail shacl-gate`): the ontology and its concept schemes conform; the RDF produced by the
  backend tests (3,819 triples) conforms.
* **ABI up to date** (CI step): `node scripts/export-abi.js` leaves the committed ABI files unchanged.
* **Type check** (`tsc -b --noEmit`) and **production build** (`vite build`) of the web app: no errors.
* **Clean checkout build**: from `git archive` of the release (tracked files only), `pip install ./backend` and
  `npm ci && npm run build` (what the two Dockerfiles run) succeed; the installed CLI's SHACL gate passes and the
  API app imports.
* **Evaluation re-score**: `eval/evaluate.py --predictions eval/results/predictions_gpt-oss-120b.json`
  reproduces the stored result (macro F1 0.704, micro F1 0.699, 175 clauses) without calling the LLM.
* **Deployed contracts**: both Sepolia contracts are source-verified on Etherscan (`PolicyAnchor`, solc 0.8.24):
  live `0xDF3DB91777037C5416A32B55638acb9F0bFDD930`, demo `0xAAc7d80eFCDF0563bE32b4f123373AAC15CB05d8`.

Machine-readable results: [`test_results/backend-junit.xml`](test_results/backend-junit.xml),
[`test_results/frontend-junit.xml`](test_results/frontend-junit.xml),
[`test_results/contracts.txt`](test_results/contracts.txt).

## Result: acceptance checks of running systems

Scripts and how to run them: [`tests/acceptance/`](../tests/acceptance/README.md).

| Run | What ran | Checks | Passed |
| --- | --- | ---: | ---: |
| Deployment on PostgreSQL | `init-db`, `add-agreed-services`, `create-operator`, a real crawl of Telegram's two documents, `objectives`, then the API on PostgreSQL: 10 agreed services served, operator sign-in and queue, a non-agreed service refused, a question with nothing published answered "No supported change found", versions and the crawl run stored in PostgreSQL | 11 | 11 |
| API and chain (`api_smoke.py`) | demo world seeded through the real pipeline (replayed model) and anchored on a local chain: 16 versions, 13 anchored. Every endpoint; for each of the 13 anchored versions, sha256 of the served text equals the on-chain `docHash`, a clause's Merkle proof reaches the on-chain `clauseRoot`, and a one-character edit changes the hash; 8 version pairs compared and their Turtle exports parsed; the S1, S7 and S8 scenarios | 81 | 81 |
| Browser (`e2e.cjs`) | the built web app with the demo: search, timeline, the location question (cited answer in 1.6 s) and the contacts question (no change), Verify giving Match for the tracked copy and Mismatch for an uploaded copy with one character changed, operator sign-in, no sideways scrolling at 375 px on every page, no errors in the browser console | 19 | 19 |
| **Total** | | **111** | **111** |

Results: [`test_results/acceptance/`](test_results/acceptance/).

**Found and fixed by these runs:** the answer page asked the API to compare two versions of *different*
documents for a moment while it loaded (HTTP 400 in the browser console, no visible effect). Fixed in
`frontend/src/pages/Answer.tsx`; the browser run above is on the fixed build.

## The proposal's test cases

| Story | Test case in the proposal | Automated by | Result |
| --- | --- | --- | --- |
| S1 | Ask about location changes between v6 and v7 of a seeded messaging app; added location clause, version links, < 5 s | `backend/tests/test_qa.py::test_nominal_location_question`, `test_api.py::test_ask_nominal_under_five_seconds`, browser run | passed |
| S2 | Service with 4 versions: ordered by date, category tags | `test_api.py::test_service_timeline_is_ordered_and_tagged`, `test_changes.py::test_timeline_categories_for_four_versions` | passed |
| S3 | Pipeline on a 9,000-word policy: every clause has a concept and confidence, SHACL conforms, low-confidence clauses queued | `test_pipeline.py::test_9000_word_real_policy`, `test_low_confidence_clauses_go_to_review_queue_and_block_publication`, `test_concept_outside_ontology_is_retried_once_then_rejected` | passed |
| S4 | Export the change set of a pair with 5 known changes as Turtle | `test_changes.py::test_streamly_pair_has_five_known_changes_one_record_per_changed_concept`, `test_turtle_export_loads_in_rdflib_with_one_change_record_per_concept`, `test_api.py::test_compare_and_turtle_export` | passed |
| S5 | Verify an anchored version (Match) and a copy with one edited character (Mismatch) | `test_chain_integration.py::test_worker_anchors_and_page_can_verify`, `test_api.py::test_verify_data_and_text_hash`, `frontend/src/lib/verify.test.ts`, browser run | passed |
| S6 | Anchor from the registered key (event), from another address (`NotAuthorised`), twice (`AlreadyAnchored`) | `contracts/test/PolicyAnchor.test.js` (10 cases), `test_chain_integration.py::test_contract_rejects_second_anchor_and_foreign_key` | passed |
| S7 | Add an agreed service and a non-agreed one (refused) | `test_registry.py::test_adding_agreed_service_uses_agreed_urls`, `test_service_not_on_agreed_list_is_refused`, `test_api.py::test_adding_services`, both acceptance API runs | passed |
| S8 | Contacts question on a pair without contact clauses ("No supported change found"); every sentence of 20 answers cited | `test_qa.py::test_absent_contacts_question`, `test_twenty_sample_answers_every_sentence_cited`, `test_unsupported_drafts_are_replaced`, browser run | passed |

The proposal's boundary scenario (a changed date in the footer must not create a new version) is
`test_crawler.py::test_footer_date_change_hashes_the_same` (passed).

## Backend test cases per file

| File | Cases | | File | Cases |
| --- | ---: | --- | --- | ---: |
| `test_anchor.py` | 7 | | `test_locate.py` | 5 |
| `test_api.py` | 14 | | `test_merkle.py` | 13 |
| `test_chain_integration.py` | 2 | | `test_pipeline.py` | 8 |
| `test_changes.py` | 5 | | `test_postgres.py` | 1 |
| `test_competency_questions.py` | 18 | | `test_qa.py` | 14 |
| `test_crawler.py` | 9 | | `test_registry.py` | 5 |
| `test_demo.py` | 15 | | `test_shacl_gate.py` | 4 |
| `test_llm.py` | 8 | | | |

## Dependency audit (9 December 2026)

Reported, not changed in this release:

| Where | Finding | Note |
| --- | --- | --- |
| Smart contract, runtime dependencies | 0 known vulnerabilities (`npm audit --omit=dev`) | the Hardhat toolchain's development dependencies have advisories; they never run in production |
| Web app, runtime dependencies | `react-router-dom` 6.x (moderate) through `react-router` (high: open redirect via a backslash in `<Link>`, SSR error deserialisation); `ethers` 6 through `ws` 8 (high: memory exhaustion in Node's WebSocket client) | the app is client-side only (no SSR) and links only to its own routes; `ws` is used by ethers' Node WebSocket provider, which the browser bundle does not use. The fix is a major upgrade to React Router 7 |
| Backend (`pip-audit`) | `soupsieve` 2.10: 3 advisories, fixed in 3.0.2 / 4.0.0 | pulled in by BeautifulSoup for HTML cleaning |

## What these tests do not cover

* **Docker images**: `docker compose config` is valid, and the clean-checkout build runs the Dockerfiles' install
  and build steps, but the images themselves were not built here (no access to a Docker daemon on the test machine).
* **The real LLM**: the backend tests use a deterministic stand-in and the demo replays recorded model output; the
  real model's accuracy is measured by `eval/evaluate.py` (see `eval/README.md`).
* **The measured objectives that need people** (hand-checked classification labels, the task test with users, the
  review of 50 answers) are reported in the project submission, not here.

## Reproduce

```bash
cd contracts && npm ci && npm run gas
cd contracts && npx hardhat node &          # local chain for the integration tests
export TEST_DATABASE_URL=postgresql+psycopg://user:password@localhost:5432/clausetrail_test   # optional: the PostgreSQL case
cd backend && pip install -e ".[dev]" && HARDHAT_RPC_URL=http://127.0.0.1:8545 pytest -q -rs
cd backend && clausetrail shacl-gate
cd frontend && npm ci && npm test && npx tsc -b --noEmit && npm run build
# acceptance checks of a running demo: tests/acceptance/README.md
```
