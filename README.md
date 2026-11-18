# ClauseTrail

Ontology-based privacy-terms change tracker anchored on Ethereum (SEN0401 Special Topics: Blockchain,
2026–2027 Fall). The proposal is in [`proposal/`](proposal/proposal.md).

ClauseTrail crawls the privacy policies and terms of service of 10 apps students use, splits every
new version into clauses with an LLM, classifies each clause against a privacy ontology (what data,
what purpose, which recipient, how long it is kept, which user right), validates the result with
SHACL, and anchors a fingerprint of each published version on Ethereum Sepolia. App users ask
"what changed about my data?" and get a clause-level answer in which every sentence cites a stored
clause, with a link to the transaction that proves when that version was captured. It is not legal
advice.

## Repository layout

| Path | What |
| --- | --- |
| `contracts/` | `PolicyAnchor` Solidity contract, Hardhat tests, deploy / key-rotation scripts |
| `ontology/` | `clausetrail.ttl` (OWL 2 core), `concepts.ttl` (SKOS schemes aligned with W3C DPV), `shapes.ttl` (SHACL), `queries/` (competency questions) |
| `backend/` | Python package `clausetrail`: crawler + version store, clause pipeline, RDF graph store + SPARQL change engine, anchoring worker, grounded Q&A, FastAPI API, scheduler, CLI |
| `frontend/` | React web app: home, service timeline + Q&A + compare/export, answer view, verify page, review page |
| `eval/` | labelled evaluation set (175 clauses / 7 policies), macro-F1 script, answer review, task-test material |
| `services_agreed.csv` | the 10 services agreed with the customer (capture is limited to these and their own domains) |
| `docs/` | [complete guide (PDF)](docs/ClauseTrail_Guide.pdf), [API reference](docs/api.md), [ontology requirements (LOT)](docs/ontology/ORSD.md), [demo with fictional apps](docs/demo.md) |

## Architecture

```
            ┌──────────── Web app (React) ─────────────┐
            │ search · timeline · Q&A · answer · verify │──── reads PolicyAnchor directly (public RPC)
            └───────────────┬──────────────────────────┘
                            │ HTTP
                   ┌────────▼─────────┐        ┌──────────────────────┐
                   │ Backend API      │◄──────►│ PostgreSQL           │ raw text, crawl metadata,
                   │ (FastAPI)        │        │                      │ review queue, questions
                   └────────┬─────────┘        └──────────────────────┘
                            │                  ┌──────────────────────┐
                            ├─────────────────►│ RDFLib graph store   │ versions, clauses, concepts,
                            │                  │ (N-Quads, SPARQL 1.1)│ change records, anchors, PROV-O
 ┌──────────────────────────┴───────┐          └──────────────────────┘
 │ Worker (APScheduler)             │
 │ daily crawl → ClausePipeline     │── LLM API (OpenAI-compatible, temp 0, prompt v1)
 │   → SHACL gate → review/publish  │── pySHACL
 │   → AnchorWorker (Merkle root)   │── web3.py ──► PolicyAnchor on Sepolia
 └──────────────────────────────────┘
```

Version life cycle (state machine): `captured → extracted → (invalid → retry once → rejected) |
validated → (in_review → approved | rejected) → published → anchoring → anchored`, with
`anchoring → anchor_pending` after 3 failed transactions and back to `anchoring` on manual retry.
`anchored` is final.

## Quick start (Docker)

```bash
cp .env.example .env          # set LLM_API_KEY, POLICY_ANCHOR_ADDRESS, ANCHOR_PRIVATE_KEY, ...
docker compose up --build     # web http://localhost:8080, API http://localhost:8000/docs
docker compose exec api clausetrail add-agreed-services
docker compose exec api clausetrail create-operator "Your name"   # prints the review-page token
```

The worker crawls every day at `CRAWL_HOUR_UTC`, runs the clause pipeline every 5 minutes and the
anchoring worker every 2 minutes. An operator can also trigger a re-crawl or upload a snapshot on the
review page.

## Local development

```bash
# backend
cd backend && python -m venv .venv && . .venv/bin/activate && pip install -e ".[dev]"
pytest                                     # unit + integration tests
uvicorn clausetrail.api.app:app --reload   # API on :8000

# contracts
cd contracts && npm ci && npx hardhat test && npm run gas

# web app
cd frontend && npm ci && npm run dev       # http://localhost:5173 (VITE_API_URL=http://localhost:8000)
```

## Demo

A demo with four **fictional** apps shows every step of the pipeline on demand (a policy page changes →
Re-crawl → clauses → SHACL → review → publish → change records → anchor on Sepolia → Ask → Verify),
including SHACL rejection, anchor pending + retry, robots.txt + snapshot upload and the footer-date
case. It runs under `/demo` on the same site with its own API, database and PolicyAnchor
([`0xAAc7…05d8`](https://sepolia.etherscan.io/address/0xAAc7d80eFCDF0563bE32b4f123373AAC15CB05d8#code));
the live data is never touched. Presenter script, case list and how to run it: [docs/demo.md](docs/demo.md).

```bash
cd backend && .venv/bin/python scripts/seed_demo.py --chain sepolia && .venv/bin/python scripts/demo_api.py --port 8001
# operator token for the demo: ct_demo_operator_token
```

## Smart contract

`PolicyAnchor` stores, per `(serviceId, versionNo)`, the SHA-256 of the normalised document, the
Merkle root of its clause hashes and the block timestamp, and emits `Anchored`. Only the registered
anchoring key can write (`NotAuthorised` otherwise), each slot can be written once
(`AlreadyAnchored`), and the owner can rotate the anchoring key (`setAnchorKey`). Full text and
clauses stay off chain.

**Deployed on Sepolia:** [`0xDF3DB91777037C5416A32B55638acb9F0bFDD930`](https://sepolia.etherscan.io/address/0xDF3DB91777037C5416A32B55638acb9F0bFDD930#code)
(deploy tx `0x3685d624…0186ce`, block 12155046; details in `contracts/deployments/sepolia.json`).

Measured gas – it differs from the proposal's ~70k estimate:

| | Hardhat (local EVM) | Sepolia (live network; new storage and new accounts cost far more gas there) |
| --- | --- | --- |
| `anchor()` – three new storage slots | ~93.9k | ~356k (`eth_estimateGas`) |
| deployment | 297k | 1.88M |

At ~1 gwei that is about 0.00036 Sepolia ETH per anchored version; the anchoring wallet holds 0.02.

The Merkle tree uses domain-separated SHA-256 (`leaf = H(0x00‖clauseHash)`,
`node = H(0x01‖left‖right)`, odd node promoted); `GET /api/services/{slug}/versions/{n}/clauses/{pos}/proof`
returns the proof that one clause belongs to an anchored version.

Deploy (keys from `.env`, or from GitHub Actions secrets with the *Deploy PolicyAnchor* workflow):

```bash
cd contracts
npx hardhat run scripts/deploy.js --network sepolia       # writes deployments/sepolia.json and verifies on Etherscan
NEW_ANCHOR_ADDRESS=0x... npx hardhat run scripts/rotate-anchor-key.js --network sepolia
```

## Ontology and semantic layer

* OWL 2 core + 96 SKOS concepts (50 top-level categories) in five schemes, every concept aligned to
  W3C DPV with SKOS mappings; user rights carry their KVKK article. Built with the LOT methodology in
  Protégé-compatible Turtle – see [docs/ontology/ORSD.md](docs/ontology/ORSD.md).
* SHACL shapes reject malformed LLM output and concepts outside the ontology before anything is
  published or anchored; CI runs the same pySHACL gate on the ontology and on the RDF the tests produce
  (`clausetrail shacl-gate`).
* PROV-O: each version `prov:wasGeneratedBy` a crawl run, each clause an extraction run with the
  model name and prompt version; reviewed clauses record the operator.
* The change engine is SPARQL ("clauses about location present in v7 but not in v6"), paired into
  added / removed / modified change records per concept.
* Stable IRIs under `https://w3id.org/clausetrail/id/`, served by `GET /id/...` with content
  negotiation (Turtle, JSON-LD, N-Triples, RDF/XML; browsers are redirected to the web app).
* Q&A follows the GraphRAG pattern: question → ontology concepts (SKOS labels) → SPARQL change
  records → LLM answer from those clauses only → citation checker. Any sentence without a valid
  clause citation (or with a legal judgement) turns the answer into "No supported change found".

## Configuration

All settings are environment variables; see [`.env.example`](.env.example). The LLM is any
OpenAI-compatible chat-completions API (`LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL`), with an optional
fallback model, possibly at another provider, used when the first one fails or is rate limited
(`LLM_FALLBACK_*`; `LLM_FALLBACK_STAGES` picks the stages, segmentation by default). Each version records
which model processed it. Results are cached per input and prompt version (a retry attempt keeps its own
cache, so a run cut short by a rate limit resumes instead of starting over), and only changed versions
are processed.

## Objectives and evaluation

See [`eval/README.md`](eval/README.md). `clausetrail objectives --check-chain` reports the services
outside the agreed list and the share of published versions whose anchor re-checks on chain.

## Traceability to the proposal

| Proposal item | Where |
| --- | --- |
| Scheduled crawler, normalisation, SHA-256, new version only on change | `backend/clausetrail/crawler/`, `worker.py`; `tests/test_crawler.py` |
| Version history API | `GET /api/services/{slug}/versions` |
| Privacy ontology (OWL 2 + SKOS, DPV-aligned) | `ontology/clausetrail.ttl`, `ontology/concepts.ttl` |
| LLM segmenter + classifier emitting SHACL-validated RDF | `backend/clausetrail/pipeline/`, `graph/rdf.py`, `ontology/shapes.ttl` |
| Labelled evaluation set (150–200 clauses, 6–8 policies) | `eval/labelled_clauses.csv` (175 / 7) |
| PolicyAnchor on Sepolia (hash + clause Merkle root) | `contracts/`, `backend/clausetrail/chain/` |
| Public verification page | `frontend` `/verify` (hash recomputed in the browser, `getAnchor()` read directly) |
| Responsive web app with search, timeline, Q&A | `frontend` `/`, `/service/:slug`, `/service/:slug/answer` |
| Grounded answers citing clauses, < 5 s | `backend/clausetrail/qa/`; `tests/test_qa.py`, `tests/test_api.py` |
| Review of low-confidence clauses (< 0.75) | `frontend` `/review`, `/api/operator/*` |
| Turtle export of a change set | `GET /api/services/{slug}/compare.ttl` |
| Test scenarios: nominal / SHACL rejection / AlreadyAnchored / footer-date boundary / absent | `test_qa.py::test_nominal_location_question`, `test_pipeline.py::test_concept_outside_ontology_is_retried_once_then_rejected`, `contracts/test`, `test_crawler.py::test_footer_date_change_hashes_the_same`, `test_qa.py::test_absent_contacts_question` |
