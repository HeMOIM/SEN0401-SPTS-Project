# ClauseTrail demo with fictional apps

The live tracker follows real apps, and real policies change rarely. The demo lets a presenter show
every step of the pipeline in ten minutes, on demand, without touching the live data:

> a policy website changes → Re-crawl → AI clauses → SHACL → review → publish → change records →
> anchor on Sepolia → Ask → Verify

It is the same web app and the same backend code, under **`/demo`** on the same site (for example
`http://<host>:5173/demo/`). Everything in it is clearly fictional:

* four made-up apps on `.example` domains (ChatterBox, QuickBite, Streamly, FitTrack) with policy texts
  written for the demo; no real company is named or imitated;
* every demo page carries the notice "Demo with fictional apps. Not real companies' terms." and a link
  back to the live tracker;
* its own database, graph, agreed list (`backend/demo/services_agreed.demo.csv`), IRI base
  (`https://w3id.org/clausetrail/demo/id/`) and its **own PolicyAnchor contract on Sepolia**,
  [`0xAAc7d80eFCDF0563bE32b4f123373AAC15CB05d8`](https://sepolia.etherscan.io/address/0xAAc7d80eFCDF0563bE32b4f123373AAC15CB05d8#code)
  (deploy tx `0x1f19cebb…a99ed1`, block 12160303; `backend/demo/chain.sepolia.json`). The live contract
  `0xDF3D…D930` is never written by the demo.

## What is real and what is replayed

| Step | In the demo |
| --- | --- |
| Policy website | Served by the demo API itself (`/api/demo-site/<host>/<path>`, one robots.txt per host). Each page has prepared versions; the presenter makes the website publish the next one. |
| Crawler, robots.txt, normalisation, SHA-256, "unchanged" | The real crawler code. `CRAWL_HOST_OVERRIDE` sends `https://quickbite.example/privacy` to the demo website; nothing else changes. |
| LLM segmentation + classification | The **demo replay model** `clausetrail-demo-replay`: it returns the clauses and concepts written in `backend/demo/fixture.json`, with no network call. Its name is recorded on every extraction run, so the provenance is honest. For two Streamly clauses it deliberately answers with a scheme heading (`DataCategories`, `Recipients`) instead of a concept, the kind of slip a real model makes. |
| SHACL gate, retry, rejection, review queue (< 0.75), publish, change records (SPARQL), Merkle root | The real pipeline. |
| Anchoring | Real transactions on Sepolia (the demo contract), by the API right after publishing (the live tracker's worker does it every 2 minutes). The one "anchoring failed 3 times" case is recorded by the seed without sending a failing transaction. |
| Ask | The real retrieval and citation checker with the extractive answer (no LLM); the answer is cited clause by clause. |
| Verify | The browser reads the demo contract directly, as on the live tracker. |

## Every case and where to see it

Version numbers count per app across its documents (that is the on-chain slot `(serviceId, versionNo)`).

| Case | App, version | State after the seed | Where to point | Proposal item |
| --- | --- | --- | --- | --- |
| Long history, timeline | ChatterBox privacy v1, v3, v4, v5, v7 (Jan–Oct 2026); terms v2, v6 | all published and anchored | ChatterBox page: trail, proof words, Verify links | version history, timeline |
| Modified (twice) | ChatterBox privacy: undelivered messages kept 30 → 90 days (v1 → v3), 90 → 180 days (v5 → v7) | | compare v1 → v3 and v5 → v7: "modified", words struck and added | change records (modified) |
| Added | ChatterBox: date of birth (v3), email shared with group affiliates (v4), approximate and live location (v5) | | compare v1 → v7 | change records (added) |
| Removed | ChatterBox v5 drops "We never sell your personal data to anyone." | | compare v4 → v5 | change records (removed) |
| Review history | ChatterBox v5 and v7: the location clause came back at 71 %, the Demo presenter corrected it | | clause concepts on v5 | review of low-confidence clauses |
| Since ranges, Ask | ChatterBox | | Ask with Since = a date | grounded Q&A |
| Live: change → review → publish → anchor | QuickBite privacy: v1, v3 anchored; the website holds a prepared third version (GPS location during delivery, new advertising partner Brightpath Media, one vague clause at 62 %) | becomes **v4, in review** after Re-crawl | Review → Clauses to check, Publish, QuickBite page, Etherscan | crawl → LLM → SHACL → review → publish → anchor |
| Normalisation boundary | QuickBite terms v2: the website's next step changes only the footer date | Re-crawl says "unchanged" | the re-crawl's live status | footer-date test scenario |
| SHACL fails, retry passes | Streamly privacy v3 | extraction history: attempt 1 invalid, attempt 2 valid; anchored | Verify / service page; the run report in the database | SHACL gate, retry once |
| Rejected after two SHACL failures | Streamly privacy v4 | rejected, with the SHACL report | Review → Rejected versions → Show report | SHACL rejection scenario |
| Anchor pending + Retry | Streamly privacy v5 | anchor pending after 3 recorded failed attempts | Review → Anchor pending → Retry anchor | AnchorPending state, manual retry |
| Not anchored | Streamly terms v2 | anchor pending, never retried: its slot is empty on chain | Verify → Streamly → v2 → Verify this version: **Not anchored** (the demo lets Verify run for a pending version; the live tracker disables it) | public verification |
| Robots failure + snapshot | FitTrack terms (robots.txt: `Disallow: /terms`) | never captured | Re-crawl → "robots.txt asks crawlers not to fetch it"; Download the snapshot file → Upload a snapshot → **v2** processed and anchored | robots.txt, manual snapshot |
| One version | FitTrack privacy v1 | published, anchored | FitTrack page: "nothing to compare yet" notice above Ask | |
| Big auto-published change | FitTrack privacy, prepared next version: steps, sleep and heart rate shared with Northwind Insurance; the promise not to do so removed; every clause ≥ 0.75 | becomes **v3, published and anchored without review** | FitTrack page: compare v1 → v3 | all ≥ 0.75 → publish |

## Ten-minute script

Before the session: open `/demo/review`, choose **Sign in with the demo token**
(`ct_demo_operator_token`, public on purpose) and press **Reset the demo** if anyone used it before
(about a minute; no transaction is sent). Keep a second tab on `/demo/`.

1. **The demo and its apps (0:00–1:00).** Open `/demo/`. Point at the notice: fictional apps, separate
   data, separate contract. Four apps, latest change first, each with its trail strip.
   *Proposal: responsive web app with search.*
2. **History and changes (1:00–3:00).** Open **ChatterBox**. The trail shows seven captures of two
   documents over 2026; each row says Anchored. On the Privacy policy tab tick v1 and v7 (From/To): the
   change list groups the changes by category. Point at *modified* retention (30 → 180 days, struck and
   added words), *added* location and affiliates, *removed* "We never sell your personal data to
   anyone." Download the change set as Turtle. *Proposal: version history, SPARQL change records,
   Turtle export.*
3. **Ask (3:00–4:30).** In the ask bar under the trail ask "Do they share my location?": every sentence
   cites a clause (`v5-c…`), each quote has its version and a Verify link. Back, set **Since** to
   *A date…* 1 July 2026 and ask "How long do they keep my messages?": only the change after that date
   is used. Then ask "Did anything change about my contacts?": **No change found for this question**.
   *Proposal: grounded answers, citation check, the "absent" scenario.*
4. **Verify (4:30–5:30).** From a ChatterBox answer or row, follow **Verify**: the tracked copy's
   SHA-256 is recomputed in the browser and compared with the demo contract's `getAnchor()`: **Match**,
   with the transaction on Etherscan. Download the tracked copy, change one word, choose *Upload a file*
   and check it: **Mismatch**, the differing hash groups marked. Choose Streamly and version 2 (terms):
   **Verify this version** → **Not anchored**: the contract holds no record for it (its anchor is pending).
   *Proposal: public verification page.*
5. **A live change, end to end (5:30–8:00).** Go to **Review**. Under **Demo website**:
   * QuickBite terms of service → **Publish the next version on the demo website** (only the footer
     date changes);
   * QuickBite privacy policy → **Publish the next version on the demo website**;
   * under **Tracked apps**, QuickBite → **Re-crawl**. The live status shows the terms *unchanged* (the
     footer is not part of the normalised text, so the hash is the same) and the privacy policy as
     *new version v4*, read by the AI step, then **In review**;
   * under **Clauses to check**: the vague Brightpath clause at 62 % → **Approve** (or **Correct** its
     concepts). Do not reject it: rejecting a clause changes the clause root, and the slot on chain
     already holds the fingerprint from an earlier run;
   * **Publish QuickBite version 4**. Open QuickBite: v4 is published, then **Anchored** within about
     half a minute; its Verify link shows the transaction on Etherscan, and comparing v3 → v4 shows the
     precise location and the new advertising partner.
   *Proposal: the whole process flow, steps 1–9.*
6. **Failures the pipeline handles (8:00–9:00).** On Review, **Rejected versions**: Streamly version 4
   → **Show report**: the SHACL violations (a heading used as a concept) after two attempts.
   **Anchor pending**: Streamly version 5, three failed attempts → **Retry anchor**; the Streamly page
   shows v5 Anchored shortly after. (Leave Streamly version 2 pending: it is the Not anchored example.)
   *Proposal: SHACL rejection, anchor pending → retry.*
7. **Robots and snapshots (9:00–10:00).** FitTrack → **Re-crawl**: the terms *were not fetched: the
   site's robots.txt asks crawlers not to fetch it*. Under Demo website → **Download the snapshot file**,
   then **Upload a snapshot**: App FitTrack, source address `https://fittrack.example/terms` (Copy), the
   file → FitTrack version 2 is processed, published and anchored. Last, FitTrack privacy policy →
   **Publish the next version on the demo website** → **Re-crawl**: version 3 is published and anchored
   without review (every clause ≥ 0.75); on the FitTrack page compare v1 → v3: health data shared with
   an insurer. *Proposal: robots.txt compliance, manual snapshot, auto-publish.*

Afterwards press **Reset the demo**.

**Keep this order** for QuickBite and FitTrack: version numbers count per app, and each on-chain slot
`(serviceId, versionNo)` can be written once. The first run of each live step anchored it for real;
after a reset the same step with the same text gets the same fingerprint, so it is recognised as
already anchored and shown with its original transaction (no new gas). A different order (e.g. FitTrack
privacy before the terms snapshot) would put a different text in an already written slot: anchoring then
fails loudly and the version stays "anchor pending" with "slot already holds a different hash on chain".

## Run the demo

Seed it once (anchors on Sepolia with the anchoring key from `.env`; versions already anchored there
are found again, so re-running sends no transaction), then run its API on port 8001:

```bash
cd backend
.venv/bin/python scripts/seed_demo.py --chain sepolia            # or --chain hardhat (local node) / --chain fake
.venv/bin/python scripts/demo_api.py --port 8001                 # demo API on 127.0.0.1:8001
```

The web app proxies `/demo-api/*` to `DEMO_API_PROXY_TARGET` (default `http://127.0.0.1:8001`) with the
path rewritten to `/api/*`, in `vite dev` and `vite preview` alike, so the same build serves the live
tracker at `/` and the demo at `/demo/`. Locally:

```bash
cd frontend && npm run dev     # then open http://localhost:5173/demo/
```

Files: `backend/demo/content.py` (the texts and cases; `python demo/content.py` regenerates
`backend/demo/fixture.json`), `backend/clausetrail/demo/` (replay model, demo website, seed/reset,
demo endpoints), `backend/scripts/seed_demo.py`, `backend/scripts/demo_api.py`. The demo's database,
graph and website state live in `backend/var/demo/` (not committed). Demo-only endpoints answer 404
unless `DEMO_MODE=true`; see [api.md](api.md#demo-endpoints-demo_modetrue-only).
