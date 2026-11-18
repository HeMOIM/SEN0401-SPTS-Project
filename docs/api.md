# ClauseTrail HTTP API

Base URL: the FastAPI backend (`uvicorn clausetrail.api.app:app`, default `http://localhost:8000`).
Interactive OpenAPI docs are served at `/docs`. Example responses captured from the test seed
(`backend/tests/seed.py`) are in [`api-examples/`](api-examples/).

All times are ISO-8601 UTC (`...Z`). Hashes are lower-case hex SHA-256 without `0x`; transaction
hashes are `0x`-prefixed.

## Public endpoints

| Method | Path | What it returns |
| --- | --- | --- |
| GET | `/api/config` | `chainId`, `contractAddress`, `publicRpcUrl`, `etherscanBaseUrl`, `publicBaseIri`, `disclaimer`, `confidenceThreshold` ([example](api-examples/config.json)) |
| GET | `/api/concepts` | every ontology concept: `id`, `iri`, `label`, `altLabels`, `definition`, `kind`, `kindLabel`, `scheme`, `broader`, `top`, `deprecated`, `kvkk`, `gdpr` |
| GET | `/api/services?q=` | service search (name, slug, category): `slug`, `name`, `category`, `versionCount`, `latestVersion` ([example](api-examples/services.json)) |
| GET | `/api/services/recent?limit=8` | recently changed apps, newest first: `slug`, `name`, `category`, `version` (a timeline entry) ([example](api-examples/recent.json)) |
| GET | `/api/services/{slug}` | service page: `slug`, `name`, `category`, `serviceId`, `policyUrls`, `iri`, `timeline[]` ordered by capture date ([example](api-examples/service.json)) |
| GET | `/api/services/{slug}/versions` | version history: every captured version (all states) with `versionNo`, `capturedAt`, `sourceUrl`, `docHash`, `status` ([example](api-examples/versions.json)) |
| GET | `/api/services/{slug}/versions/{no}` | one published version with its `clauses[]` (`id` like `v7-c41`, `text`, `clauseHash`, `confidence`, `concepts[]`) ([example](api-examples/version7.json)) |
| GET | `/api/services/{slug}/versions/{no}/text` | the normalised text (text/plain); its SHA-256 is the anchored `docHash` |
| GET | `/api/services/{slug}/versions/{no}/clauses/{position}/proof` | Merkle proof that one clause belongs to the anchored clause root ([example](api-examples/proof.json)) |
| GET | `/api/services/{slug}/compare?from=6&to=7` | change set grouped by privacy category: `categories[] {id,label,kind,kindLabel,changes[]}` and clause-level `changes[]` ([example](api-examples/compare.json)) |
| GET | `/api/services/{slug}/compare.ttl?from=6&to=7` | the same change set as a Turtle download (one `ct:ChangeRecord` per changed concept and clause) |
| POST | `/api/ask` | body `{"service": "chatterbox", "question": "...", "since": "2026-09-01"?}` → grounded answer ([example](api-examples/ask.json), [absent](api-examples/ask_absent.json)) |
| GET | `/api/verify/{slug}/{no}` | what the tracker claims for a version: `serviceId`, `versionNo`, `docHash`, `clauseRoot`, `anchorTx`, `blockTime`, `contractAddress`, `chainId` ([example](api-examples/verify.json)) |
| POST | `/api/normalise` | multipart `file` or form `text` → `{text, docHash, words}` normalised exactly like the crawler |

### Timeline entry

```json
{
  "id": 4, "versionNo": 7, "capturedAt": "2026-10-05T03:00:00Z",
  "sourceUrl": "https://chatterbox.example/privacy", "docHash": "be5a…", "status": "anchored",
  "iri": "https://w3id.org/clausetrail/id/service/chatterbox/version/7",
  "anchorTx": "0x…", "anchorUrl": "https://sepolia.etherscan.io/tx/0x…", "blockTime": "2026-11-17T12:49:14Z",
  "clauseRoot": "…", "previousVersionNo": 6, "changeCount": 3,
  "changedCategories": [{"id": "Location", "label": "Location", "kind": "DataCategory"}]
}
```

`status` is one of `captured`, `extracted`, `invalid`, `rejected`, `validated`, `in_review`, `approved`,
`published`, `anchoring`, `anchored`, `anchor_pending`. Only `published`, `anchoring`, `anchored` and
`anchor_pending` versions are public.

### Answer

```json
{
  "answer": "Your approximate location is now shared with advertising partners [v7-c41].",
  "supported": true,
  "sentences": [{"text": "…", "citations": ["v7-c41"]}],
  "changes": [{
    "changeType": "added", "citation": "v7-c41",
    "oldClause": null,
    "newClause": {"id": "v7-c41", "iri": "…", "versionNo": 7, "position": 41, "text": "…"},
    "concepts": [{"id": "ApproximateLocation", "label": "Approximate location", "kind": "DataCategory", "category": "Location"}]
  }],
  "versions": [{"versionNo": 7, "anchorTx": "0x…", "anchorUrl": "https://sepolia.etherscan.io/tx/0x…", "blockTime": "…", "docHash": "…", "capturedAt": "…", "sourceUrl": "…", "status": "anchored"}],
  "matchedConcepts": [{"id": "Location", "label": "Location"}],
  "generatedBy": "llm | extractive | none",
  "latencyMs": 412,
  "disclaimer": "ClauseTrail reports what a service's published terms say … not legal advice …"
}
```

When no stored clause supports an answer, `answer` is exactly `No supported change found`,
`supported` is `false` and `changes` is empty.

## Operator endpoints

Send `Authorization: Bearer <token>` (create one with `clausetrail create-operator "Name"`).

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/operator/me` | who am I |
| GET | `/api/operator/queue` | `lowConfidence[]` clauses (`id`, `clauseId`, `service`, `versionId`, `versionNo`, `text`, `confidence`, `concepts[]`), `inReview[]`, `rejected[]` (with `rejectionReason` and `lastRun.report`), `anchorPending[]` (with `anchorError`) |
| POST | `/api/operator/clauses/{id}/approve` | accept the proposed concepts |
| POST | `/api/operator/clauses/{id}/correct` | body `{"concepts": ["ServiceProviders", "Analytics"]}` |
| POST | `/api/operator/clauses/{id}/reject` | drop the clause from publication |
| POST | `/api/operator/versions/{id}/publish` | approve publication once no clause is pending (409 otherwise) |
| POST | `/api/operator/versions/{id}/reject` | body `{"reason": "..."}` |
| POST | `/api/operator/versions/{id}/retry-anchor` | anchor pending → anchoring (the worker retries within 2 minutes) |
| GET | `/api/operator/services` | `tracked[]` and the `agreed[]` list from `services_agreed.csv` |
| POST | `/api/operator/services` | body `{"service": "quickbite", "policyUrls": [...]?}`; 400 with a message if the service is not on the agreed list or a URL is not on its own domain |
| DELETE | `/api/operator/services/{slug}` | stop tracking (retire) a service |
| POST | `/api/operator/services/{slug}/crawl` | re-crawl now (202 with the queued `run`; runs in the background, then the clause pipeline) |
| GET | `/api/operator/crawl-runs?service=&limit=10` | recent crawl runs, newest first: `{id, service, trigger, outcome (queued/running/ok/partial/failed), startedAt, endedAt, lines[], newVersions[{versionNo, status, waitingReason}]}` |
| GET | `/api/operator/crawl-runs/{id}` | one crawl run (poll it after a re-crawl); `/api/operator/services` also gives each app's `lastCrawl` |
| POST | `/api/operator/services/{slug}/snapshot` | multipart `source_url` + `file`: manual snapshot when a site blocks the crawler |

Errors use FastAPI's `{"detail": "..."}` body; state conflicts return 409.

## Demo endpoints (`DEMO_MODE=true` only)

The API process of the [demo with fictional apps](demo.md) (`scripts/demo_api.py`) adds these; any
other API process answers 404 for them. The web app reaches the demo API under `/demo-api/*`.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/demo-site/{host}/{path}` | the demo website: a fictional app's page (e.g. `quickbite.example/privacy`) at its current step; `robots.txt` per host; `?download=1` serves the page as a snapshot file |
| GET | `/api/operator/demo/site` | `pages[]` (`slug`, `appName`, `doc`, `docName`, `url`, `sitePath`, `blockedByRobots`, `step`, `steps`, `label`, `description`, `next {step,label,description}`), `snapshotSample`, `reset {running, startedAt, endedAt, error, versions}`, `contractAddress` |
| POST | `/api/operator/demo/site/{slug}/{doc}/next` | the website publishes its next prepared version of that page (409 when none is prepared) |
| POST | `/api/operator/demo/reset` | 202; rebuilds the seed world (database, graph, website steps) in the background through the real pipeline, reusing the anchors already on chain (no new transactions) |

In demo mode the API also anchors right after a publish, an auto-published re-crawl or snapshot, and a
retry (the live tracker leaves this to the worker), and `LLM_PROVIDER=demo` selects the demo replay
model (`clausetrail-demo-replay`).

## Identifiers (content negotiation)

`GET /id/<path>` dereferences `PUBLIC_BASE_IRI + <path>`, e.g.
`/id/service/chatterbox/version/7/clause/41`:

* `Accept: text/turtle` (default), `application/ld+json`, `application/n-triples`, `application/rdf+xml` → RDF description
* `Accept: text/html` → `303 See Other` to the web app (service page or verify page)

`GET /ontology` and `GET /ontology/shapes` serve the ontology and the SHACL shapes the same way.
