"""Integration test against a real PolicyAnchor deployment on a local Hardhat node.

Run `npx hardhat node` in contracts/ and set HARDHAT_RPC_URL=http://127.0.0.1:8545.
Uses Hardhat's well-known development accounts (#0 deployer/owner, #1 anchoring key, #2 stranger).
"""

from __future__ import annotations

import json
import os
from pathlib import Path

import pytest

pytestmark = pytest.mark.chain

RPC = os.environ.get("HARDHAT_RPC_URL")
ARTIFACT = Path(__file__).resolve().parents[2] / "contracts" / "artifacts" / "contracts" / "PolicyAnchor.sol" / "PolicyAnchor.json"

# Hardhat's public development keys (never use them on a real network)
OWNER_KEY = "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80"
ANCHOR_KEY = "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d"
STRANGER_KEY = "0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a"

if not RPC or not ARTIFACT.exists():
    pytest.skip("needs HARDHAT_RPC_URL and compiled contracts", allow_module_level=True)


@pytest.fixture
def deployed(env):
    from eth_account import Account
    from web3 import Web3

    w3 = Web3(Web3.HTTPProvider(RPC))
    art = json.loads(ARTIFACT.read_text())
    owner = Account.from_key(OWNER_KEY)
    anchorer = Account.from_key(ANCHOR_KEY)
    factory = w3.eth.contract(abi=art["abi"], bytecode=art["bytecode"])
    tx = factory.constructor(anchorer.address).build_transaction({"from": owner.address, "nonce": w3.eth.get_transaction_count(owner.address)})
    signed = owner.sign_transaction(tx)
    receipt = w3.eth.wait_for_transaction_receipt(w3.eth.send_raw_transaction(signed.raw_transaction))
    return receipt["contractAddress"]


def _client(env, address, key):
    from clausetrail.chain.anchor import Web3ChainClient

    settings = env.model_copy(update={"policy_anchor_address": address, "anchor_private_key": key, "chain_id": 31337})
    return Web3ChainClient(settings, rpc_urls=["http://127.0.0.1:1", RPC])  # first RPC is dead -> fallback


def test_worker_anchors_and_page_can_verify(env, deployed, session, store, llm):
    from datetime import datetime

    from clausetrail.chain.anchor import anchor_version, verify_published
    from clausetrail.models import VersionState
    from clausetrail.pipeline.process import process_version
    from clausetrail.registry import add_service
    from seed import fillers, insert_version

    chain = _client(env, deployed, ANCHOR_KEY)
    svc = add_service(session, "streamly")
    v = insert_version(session, svc, 1, "\n".join(fillers(6)), datetime(2026, 9, 1))
    process_version(session, v, llm, store)
    anchor_version(session, v, chain, store)
    assert v.state == VersionState.ANCHORED and v.anchor_tx.startswith("0x")

    onchain = chain.get_anchor(103, 1)
    assert onchain.doc_hash == v.doc_hash and onchain.clause_root == v.clause_root and onchain.block_time > 0
    assert verify_published(session, chain)[0]["match"]
    assert chain.find_anchor_tx(103, 1) == v.anchor_tx


def test_contract_rejects_second_anchor_and_foreign_key(env, deployed):
    from clausetrail.chain.anchor import AlreadyAnchored, NotAuthorised

    chain = _client(env, deployed, ANCHOR_KEY)
    chain.anchor(7, 7, "aa" * 32, "bb" * 32, 1.0)
    with pytest.raises(AlreadyAnchored):
        chain.anchor(7, 7, "cc" * 32, "dd" * 32, 1.0)
    assert chain.get_anchor(7, 7).doc_hash == "aa" * 32

    stranger = _client(env, deployed, STRANGER_KEY)
    with pytest.raises(NotAuthorised):
        stranger.anchor(7, 8, "aa" * 32, "bb" * 32, 1.0)
