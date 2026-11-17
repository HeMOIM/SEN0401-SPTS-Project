"""Load the fictional demo services (ChatterBox, QuickBite, Streamly) into a separate demo database.

For local UI work and the acceptance screen recordings, without an LLM key:
the demo uses the test keyword classifier, and anchors either on a local Hardhat
node (``--hardhat``; deploys PolicyAnchor there) or with fake transaction hashes.

    python scripts/seed_demo.py [--hardhat http://127.0.0.1:8545]
    DATABASE_URL=sqlite:///var/demo.db GRAPH_PATH=var/demo.nq \
      AGREED_SERVICES_CSV=tests/fixtures/services_agreed.test.csv uvicorn clausetrail.api.app:app

Never point this at the production database: the demo services are not on services_agreed.csv.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path

BACKEND = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND))
sys.path.insert(0, str(BACKEND / "tests"))

HARDHAT_OWNER = "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80"
HARDHAT_ANCHORER = "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d"


def deploy_local(rpc: str) -> str:
    from eth_account import Account
    from web3 import Web3

    art = json.loads((BACKEND.parent / "contracts/artifacts/contracts/PolicyAnchor.sol/PolicyAnchor.json").read_text())
    w3 = Web3(Web3.HTTPProvider(rpc))
    owner, anchorer = Account.from_key(HARDHAT_OWNER), Account.from_key(HARDHAT_ANCHORER)
    tx = w3.eth.contract(abi=art["abi"], bytecode=art["bytecode"]).constructor(anchorer.address).build_transaction(
        {"from": owner.address, "nonce": w3.eth.get_transaction_count(owner.address)}
    )
    receipt = w3.eth.wait_for_transaction_receipt(w3.eth.send_raw_transaction(owner.sign_transaction(tx).raw_transaction))
    return receipt["contractAddress"]


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--hardhat", help="local Hardhat RPC URL; deploys PolicyAnchor and anchors for real")
    ap.add_argument("--var", default=str(BACKEND / "var"))
    args = ap.parse_args()

    var = Path(args.var)
    var.mkdir(parents=True, exist_ok=True)
    for f in ("demo.db", "demo.nq"):
        (var / f).unlink(missing_ok=True)
    env = {
        "DATABASE_URL": f"sqlite:///{var / 'demo.db'}",
        "GRAPH_PATH": str(var / "demo.nq"),
        "AGREED_SERVICES_CSV": str(BACKEND / "tests/fixtures/services_agreed.test.csv"),
    }
    if args.hardhat:
        address = deploy_local(args.hardhat)
        env.update({
            "POLICY_ANCHOR_ADDRESS": address, "ANCHOR_PRIVATE_KEY": HARDHAT_ANCHORER, "CHAIN_ID": "31337",
            "SEPOLIA_RPC_URL": args.hardhat, "SEPOLIA_RPC_URL_FALLBACK": "", "PUBLIC_RPC_URL": args.hardhat,
        })
    else:
        env["POLICY_ANCHOR_ADDRESS"] = "0x" + "ab" * 20
    os.environ.update(env)

    from clausetrail.db import get_sessionmaker, init_db
    from clausetrail.graph.store import get_store
    from fakes import FakeChain, FakeLLM
    from seed import CHATTERBOX_DATES, chatterbox_texts, quickbite_texts, seed_service, streamly_texts

    init_db()
    chain = FakeChain()
    if args.hardhat:
        from clausetrail.chain.anchor import Web3ChainClient

        chain = Web3ChainClient()
    session = get_sessionmaker()()
    store = get_store()
    seed_service(session, store, FakeLLM(), "chatterbox", chatterbox_texts(), CHATTERBOX_DATES, chain=chain)
    seed_service(session, store, FakeLLM(), "quickbite", quickbite_texts(), chain=chain)
    seed_service(session, store, FakeLLM(), "streamly", streamly_texts(), chain=chain)
    session.commit()

    from clausetrail.api.deps import hash_token
    from clausetrail.models import Operator

    token = "ct_demo_operator_token"
    session.add(Operator(name="Demo operator", role="operator", token_hash=hash_token(token)))
    session.commit()
    print("demo data ready; run the API with:")
    print(" ".join(f"{k}={v}" for k, v in env.items() if k != "ANCHOR_PRIVATE_KEY") + " uvicorn clausetrail.api.app:app")
    print(f"demo operator token: {token}")


if __name__ == "__main__":
    main()
