# Acceptance checks of a running ClauseTrail stack

Two scripts that check a running system from the outside, the way a user and an auditor would. They are
not part of `pytest` or `npm test`; `docs/test_report.md` lists their last results.

* `api_smoke.py`: every public and operator endpoint of a running API, plus independent checks
  against the chain. For every anchored version it hashes the served text and compares it with the
  `docHash` stored in `PolicyAnchor`, verifies a clause's Merkle proof against the on-chain
  `clauseRoot`, checks that a one-character edit changes the hash, parses every Turtle export, and
  runs the proposal's Q&A and agreed-list scenarios.
* `e2e.cjs`: a browser session through the demo pages: search, timeline, the nominal and absent
  questions, Verify with the tracked copy (Match) and with an uploaded copy edited by one character
  (Mismatch), the operator sign-in, phone width (375 px) and the browser console.

## Run them against the demo on a local chain

```bash
# 1. local chain
cd contracts && npx hardhat node &
# 2. demo world, anchored on that chain, and its API
cd backend && .venv/bin/python scripts/seed_demo.py --chain hardhat --var /tmp/ct-demo --port 8011
cd backend && .venv/bin/python scripts/demo_api.py --var /tmp/ct-demo --port 8011 &
# 3. the built web app, its /demo-api proxied to that API
cd frontend && VITE_API_URL= npx vite build --outDir /tmp/ct-web && \
  DEMO_API_PROXY_TARGET=http://127.0.0.1:8011 npx vite preview --outDir /tmp/ct-web --port 5178 &
# 4. the checks
ADDR=$(python3 -c "import json;print(json.load(open('/tmp/ct-demo/demo-chain.json'))['address'])")
backend/.venv/bin/python tests/acceptance/api_smoke.py http://127.0.0.1:8011 http://127.0.0.1:8545 "$ADDR"
CHROME_PATH=/path/to/chrome PUPPETEER_CORE=/path/to/node_modules/puppeteer-core \
  node tests/acceptance/e2e.cjs http://127.0.0.1:5178 http://127.0.0.1:8011
```

Both exit with 0 when every check passes and print or save each check with its detail.
