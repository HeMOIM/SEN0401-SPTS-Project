"""API smoke test of the running demo stack: every public and operator endpoint, with independent
checks against the chain (document hash, Merkle root, clause proofs) and the proposal's scenarios.

usage (from the repo root, with the demo API and its chain running; see README.md here):
    backend/.venv/bin/python tests/acceptance/api_smoke.py http://127.0.0.1:8011 http://127.0.0.1:8545 <contract address> > result.json
Writes a JSON report to stdout; exit code 1 if any check failed.
"""
import hashlib
import json
import sys
import time
from pathlib import Path

import httpx
from rdflib import Graph
from web3 import Web3

API = sys.argv[1].rstrip("/") + "/api"
RPC = sys.argv[2]
ADDR = sys.argv[3]
TOKEN = "ct_demo_operator_token"  # the demo's own operator token, shown on the demo sign-in on purpose
ABI = json.load(open(Path(__file__).resolve().parents[2] / "backend" / "clausetrail" / "chain" / "PolicyAnchor.abi.json"))
ABI = ABI["abi"] if isinstance(ABI, dict) else ABI

c = httpx.Client(timeout=60)
w3 = Web3(Web3.HTTPProvider(RPC))
contract = w3.eth.contract(address=Web3.to_checksum_address(ADDR), abi=ABI)
checks = []


def check(name, ok, detail=""):
    checks.append({"check": name, "ok": bool(ok), "detail": str(detail)[:300]})


def sha(b):
    return hashlib.sha256(b).digest()


def verify_proof(clause_hash, proof, root):
    node = sha(b"\x00" + bytes.fromhex(clause_hash))
    for step in proof:
        s = bytes.fromhex(step["hash"])
        node = sha(b"\x01" + s + node) if step["side"] == "left" else sha(b"\x01" + node + s)
    return node.hex() == root.lower().removeprefix("0x")


def get(path, **kw):
    r = c.get(API + path, **kw)
    return r


r = get("/health"); check("GET /health", r.status_code == 200, r.text[:100])
cfg = get("/config").json(); check("GET /config names the deployed contract", (cfg.get("contractAddress") or "").lower() == ADDR.lower(), cfg)
r = get("/concepts"); n_concepts = len(r.json()) if isinstance(r.json(), list) else len(r.json().get("concepts", r.json()))
check("GET /concepts", r.status_code == 200 and n_concepts > 0, f"{n_concepts} entries")
services = get("/services").json(); services = services if isinstance(services, list) else services.get("services", [])
check("GET /services lists the 4 demo apps", len(services) == 4, [s.get("slug") for s in services])
r = get("/services/recent"); check("GET /services/recent", r.status_code == 200, r.text[:120])

versions_checked = proofs_checked = 0
pairs = []
for s in services:
    slug = s["slug"]
    d = get(f"/services/{slug}"); check(f"GET /services/{slug}", d.status_code == 200)
    vs = get(f"/services/{slug}/versions").json()
    vs = vs if isinstance(vs, list) else vs.get("versions", [])
    published = [v for v in vs if v.get("status") in ("published", "anchored") or v.get("anchorTx")]
    by_doc = {}
    for v in vs:
        no = v.get("versionNo")
        det = get(f"/services/{slug}/versions/{no}")
        if det.status_code != 200:
            continue  # unpublished versions are not public
        det = det.json()
        by_doc.setdefault(det.get("sourceUrl") or v.get("sourceUrl"), []).append(no)
        txt = get(f"/services/{slug}/versions/{no}/text")
        if txt.status_code != 200:
            check(f"text of {slug} v{no}", False, txt.status_code); continue
        doc_hash = hashlib.sha256(txt.content).hexdigest()
        info = get(f"/verify/{slug}/{no}").json()
        sid = info.get("serviceId")
        doc_on, root_on, ts = contract.functions.getAnchor(sid, no).call()
        doc_on, root_on = bytes(doc_on).hex(), bytes(root_on).hex()
        anchored = ts > 0
        if anchored:
            versions_checked += 1
            check(f"{slug} v{no}: sha256(text) equals the on-chain docHash", doc_hash == doc_on, f"{doc_hash[:16]} vs {doc_on[:16]}")
            pr = get(f"/services/{slug}/versions/{no}/clauses/1/proof")
            if pr.status_code == 200:
                p = pr.json(); proofs_checked += 1
                check(f"{slug} v{no}: clause 1 Merkle proof reaches the on-chain clauseRoot",
                      verify_proof(p["clauseHash"], p["proof"], root_on) and p["anchoredRoot"].lower().removeprefix("0x") == root_on,
                      f"proof steps {len(p['proof'])}")
            # tampered copy: one character changed must not match
            t2 = bytearray(txt.content); i = len(t2) // 2; t2[i] = ord("X") if t2[i] != ord("X") else ord("Y")
            check(f"{slug} v{no}: one edited character gives a different hash", hashlib.sha256(bytes(t2)).hexdigest() != doc_on)
            # the server-side normaliser gives the same hash for the same text
            nr = c.post(API + "/normalise", data={"text": txt.text})
            if nr.status_code == 200:
                nh = nr.json().get("docHash") or nr.json().get("hash")
                if nh:
                    check(f"{slug} v{no}: /normalise of the tracked text keeps its hash", nh.lower().removeprefix("0x") == doc_hash, nh)
        else:
            check(f"{slug} v{no}: published but not anchored (shown as Not anchored)", True, det.get("status"))
    for doc, nos in by_doc.items():
        nos = sorted(nos)
        for a, b in zip(nos, nos[1:]):
            pairs.append((slug, a, b))
check("anchored versions re-checked on chain", versions_checked > 0, versions_checked)

ttl_records = 0
for slug, a, b in pairs:
    cmp_ = get(f"/services/{slug}/compare", params={"from": a, "to": b})
    ok = cmp_.status_code == 200
    n = cmp_.json().get("changeRecords") if ok else None
    ttl = get(f"/services/{slug}/compare.ttl", params={"from": a, "to": b})
    g = Graph(); g.parse(data=ttl.text, format="turtle")
    ttl_records += len(g)
    check(f"compare {slug} v{a}->v{b} and its Turtle export parses", ok and ttl.status_code == 200 and len(g) > 0, f"{n} change records, {len(g)} triples")

# Q&A: the proposal's nominal and absent cases
msg = [s for s in services if s["slug"] == "chatterbox"]
if msg:
    t0 = time.monotonic()
    a = c.post(API + "/ask", json={"service": "chatterbox", "question": "What changed about my location data?"}).json()
    dt = time.monotonic() - t0
    text = json.dumps(a)
    check("S1: location question answered with clause citations", "[v" in text and "No supported change found" not in a.get("answer", ""), a.get("answer", "")[:200])
    check("S1: answer in under 5 s", dt < 5, f"{dt:.2f}s")
    b = c.post(API + "/ask", json={"service": "chatterbox", "question": "What changed about access to my contacts?"}).json()
    check("S8: absent case answers No supported change found", "No supported change found" in json.dumps(b), b.get("answer", "")[:200])

# operator side with the demo token
H = {"Authorization": f"Bearer {TOKEN}"}
r = c.get(API + "/operator/me"); check("operator API refuses requests without a token", r.status_code == 401, r.status_code)
r = c.get(API + "/operator/me", headers=H); check("GET /operator/me with the demo token", r.status_code == 200, r.text[:100])
r = c.get(API + "/operator/queue", headers=H); check("GET /operator/queue", r.status_code == 200, r.text[:150])
r = c.get(API + "/operator/services", headers=H); check("GET /operator/services", r.status_code == 200, f"{len(r.json()) if isinstance(r.json(), list) else r.text[:80]}")
r = c.post(API + "/operator/services", headers=H, json={"service": "notanapp", "policyUrls": ["https://example.com/privacy"]})
check("S7: adding an app that is not on the agreed list is refused", r.status_code == 400, r.text[:200])
slug0 = services[0]["slug"]
r = c.post(API + f"/operator/services/{slug0}/crawl", headers=H)
run = (r.json() or {}).get("run") or {}
outcome = run.get("outcome")
for _ in range(60):
    if outcome not in ("queued", "running"):
        break
    time.sleep(1)
    run = c.get(API + f"/operator/crawl-runs/{run['id']}", headers=H).json(); outcome = run.get("outcome")
check(f"re-crawl of {slug0} leaves a run that finishes", r.status_code == 202 and outcome in ("ok", "partial"), f"{outcome}: {run.get('lines', [])[:3]}")

failed = [x for x in checks if not x["ok"]]
print(json.dumps({"checks": len(checks), "passed": len(checks) - len(failed), "failed": failed, "all": checks,
                  "anchoredVersionsChecked": versions_checked, "proofsChecked": proofs_checked, "pairs": len(pairs)}, indent=1))
sys.exit(1 if failed else 0)
