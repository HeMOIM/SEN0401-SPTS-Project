"""Environment of the demo API process and of the seed (no settings are read here)."""

from __future__ import annotations

import json
from pathlib import Path

from ..config import BACKEND_DIR

DEFAULT_VAR = BACKEND_DIR / "var" / "demo"
CHAIN_RECORD = "demo-chain.json"  # in the var directory: which chain the seed anchored on
HARDHAT_ANCHORER = "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d"  # Hardhat's public test account #1


def sepolia_record() -> dict:
    """backend/demo/chain.sepolia.json: the demo's own PolicyAnchor on Sepolia (public facts only)."""
    data = json.loads((BACKEND_DIR / "demo" / "chain.sepolia.json").read_text(encoding="utf-8"))
    return {"chain": "sepolia", "address": data["address"], "deployBlock": data["deployBlock"], "chainId": data["chainId"]}


def read_record(var: Path) -> dict:
    path = var / CHAIN_RECORD
    if not path.exists():
        raise SystemExit(f"{path} is missing: seed the demo first (python scripts/seed_demo.py --chain sepolia --var {var})")
    return json.loads(path.read_text(encoding="utf-8"))


def write_record(var: Path, record: dict) -> None:
    var.mkdir(parents=True, exist_ok=True)
    (var / CHAIN_RECORD).write_text(json.dumps(record, indent=1) + "\n", encoding="utf-8")


def demo_environment(var: Path, record: dict, port: int = 8001) -> dict[str, str]:
    """Settings of the demo API on ``port``: its own database, graph, website state, agreed list, IRI base
    and contract; the replay model instead of the LLM. Keys (ANCHOR_PRIVATE_KEY, SEPOLIA_RPC_URL) still
    come from .env for Sepolia; for Hardhat the public test account is used."""
    var = var.resolve()
    env = {
        "DEMO_MODE": "true",
        "LLM_PROVIDER": "demo",
        "PIPELINE_PAUSED": "false",
        "DATABASE_URL": f"sqlite:///{var / 'clausetrail-demo.db'}",
        "GRAPH_PATH": str(var / "graph.nq"),
        "DEMO_SITE_STATE": str(var / "site.json"),
        "AGREED_SERVICES_CSV": str(BACKEND_DIR / "demo" / "services_agreed.demo.csv"),
        "PUBLIC_BASE_IRI": "https://w3id.org/clausetrail/demo/id/",
        "CRAWL_HOST_OVERRIDE": f"http://127.0.0.1:{port}/api/demo-site",
        "CRAWL_MIN_DELAY_S": "0.5",
        "HEADLESS_FALLBACK": "false",
        "POLICY_ANCHOR_ADDRESS": record["address"],
        "POLICY_ANCHOR_DEPLOY_BLOCK": str(record.get("deployBlock", 0)),
        "CHAIN_ID": str(record["chainId"]),
    }
    if record["chain"] == "hardhat":
        env.update({
            "SEPOLIA_RPC_URL": record["rpc"],
            "SEPOLIA_RPC_URL_FALLBACK": "",
            "PUBLIC_RPC_URL": record["rpc"],
            "ANCHOR_PRIVATE_KEY": HARDHAT_ANCHORER,
        })
    if record["chain"] == "fake":
        env["ANCHOR_PRIVATE_KEY"] = ""
    return env
