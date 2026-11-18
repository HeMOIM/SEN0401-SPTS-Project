"""Seed the ClauseTrail demo world: four fictional apps, every pipeline case, anchored on a chain.

    python scripts/seed_demo.py --chain sepolia|hardhat|fake [--var DIR] [--rpc URL] [--port 8001]

* ``sepolia``: anchors on the demo's own PolicyAnchor (backend/demo/chain.sepolia.json) with the
  anchoring key from .env. Versions already anchored there are recognised and recorded with their
  original transaction, so running it again sends no transaction.
* ``hardhat``: deploys a fresh PolicyAnchor on a local Hardhat node (``--rpc``, default
  http://127.0.0.1:8545) and anchors there.
* ``fake``: an in-memory chain (fake transaction hashes; live anchoring in the demo API is then off).

The world is built through the real pipeline (crawl of the demo website -> replay model -> SHACL ->
review -> publish -> anchor); see clausetrail/demo/world.py and docs/demo.md. It goes to its own files
in ``--var`` (default backend/var/demo), never to the live database. Then run the demo API with the
command printed at the end.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import time
from pathlib import Path

BACKEND = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND))

HARDHAT_OWNER = "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80"  # Hardhat's public test account #0


def deploy_local(rpc: str, anchorer_key: str) -> str:
    from eth_account import Account
    from web3 import Web3

    art = json.loads((BACKEND.parent / "contracts/artifacts/contracts/PolicyAnchor.sol/PolicyAnchor.json").read_text())
    w3 = Web3(Web3.HTTPProvider(rpc))
    owner, anchorer = Account.from_key(HARDHAT_OWNER), Account.from_key(anchorer_key)
    tx = w3.eth.contract(abi=art["abi"], bytecode=art["bytecode"]).constructor(anchorer.address).build_transaction(
        {"from": owner.address, "nonce": w3.eth.get_transaction_count(owner.address)}
    )
    receipt = w3.eth.wait_for_transaction_receipt(w3.eth.send_raw_transaction(owner.sign_transaction(tx).raw_transaction))
    return receipt["contractAddress"]


def main() -> None:
    from clausetrail.demo.env import DEFAULT_VAR, HARDHAT_ANCHORER, demo_environment, sepolia_record, write_record

    ap = argparse.ArgumentParser(description="Seed the ClauseTrail demo world (fictional apps).")
    ap.add_argument("--chain", choices=["sepolia", "hardhat", "fake"], required=True)
    ap.add_argument("--var", default=str(DEFAULT_VAR), help="directory for the demo database, graph and website state")
    ap.add_argument("--rpc", default="http://127.0.0.1:8545", help="Hardhat RPC URL (--chain hardhat)")
    ap.add_argument("--port", type=int, default=8001, help="port the demo API will listen on")
    args = ap.parse_args()

    var = Path(args.var).resolve()
    if args.chain == "sepolia":
        record = sepolia_record()
    elif args.chain == "hardhat":
        record = {"chain": "hardhat", "address": deploy_local(args.rpc, HARDHAT_ANCHORER), "deployBlock": 0, "chainId": 31337, "rpc": args.rpc}
    else:
        record = {"chain": "fake", "address": "0x" + "ab" * 20, "deployBlock": 0, "chainId": 11155111}
    os.environ.update(demo_environment(var, record, args.port))
    write_record(var, record)

    from clausetrail.config import get_settings
    from clausetrail.demo.world import build_world

    settings = get_settings()
    if args.chain == "fake":
        sys.path.insert(0, str(BACKEND / "tests"))
        from fakes import FakeChain

        chain = FakeChain(address=record["address"])
        sent = None
    else:
        from clausetrail.chain.anchor import Web3ChainClient

        chain = Web3ChainClient(settings)
        nonce = lambda: chain._connect().eth.get_transaction_count(chain.account.address)  # noqa: E731
        sent = nonce()

    started = time.monotonic()
    print(f"seeding the demo world into {var} (chain: {args.chain}, contract {record['address']})")
    report = build_world(settings, chain, progress=lambda line: print("  " + line, flush=True))
    states: dict[str, int] = {}
    for line in report:
        states[line["status"]] = states.get(line["status"], 0) + 1
    print(f"done in {time.monotonic() - started:.0f}s: {len(report)} versions ({', '.join(f'{n} {s}' for s, n in sorted(states.items()))})")
    if sent is not None:
        print(f"transactions sent by this run: {nonce() - sent}")
    print("demo operator token: ct_demo_operator_token")
    print("run the demo API with:")
    print(f"  cd {BACKEND} && .venv/bin/python scripts/demo_api.py --var {var} --port {args.port}")


if __name__ == "__main__":
    main()
