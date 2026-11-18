"""Anchoring worker: Merkle root, retries with higher gas, AnchorPending, manual retry, idempotency."""

from __future__ import annotations

from datetime import datetime

from clausetrail.chain.anchor import anchor_version, clause_root_for, retry_anchor, run_anchoring, verify_published
from clausetrail.chain.merkle import merkle_root
from clausetrail.graph.namespaces import CT, iris
from clausetrail.graph.validate import validate_graph
from clausetrail.models import VersionState
from clausetrail.pipeline.process import process_version
from clausetrail.registry import add_service

from fakes import FakeChain
from seed import fillers, insert_version


def _published(session, store, llm, n_clauses=6):
    svc = add_service(session, "streamly")
    v = insert_version(session, svc, 1, "\n".join(fillers(n_clauses)), datetime(2026, 9, 1))
    process_version(session, v, llm, store)
    assert v.state == VersionState.PUBLISHED
    return v


def test_published_version_is_anchored_with_clause_merkle_root(session, store, llm):
    v = _published(session, store, llm)
    chain = FakeChain()
    run_anchoring(session, chain, store)

    assert v.state == VersionState.ANCHORED
    assert v.clause_root == merkle_root([c.clause_hash for c in v.clauses])
    slot = chain.get_anchor(103, 1)
    assert slot.doc_hash == v.doc_hash and slot.clause_root == v.clause_root
    g = store.graph(iris.version_graph("streamly", 1))
    anchor = g.value(iris.version("streamly", 1), CT.anchoredBy)
    assert str(g.value(anchor, CT.txHash)) == v.anchor_tx
    assert validate_graph(g).conforms
    assert verify_published(session, chain) == [{"service": "streamly", "versionNo": 1, "match": True}]


def test_failed_transactions_retry_with_higher_gas_then_anchor_pending(session, store, llm):
    v = _published(session, store, llm)
    chain = FakeChain(fail_times=3)
    anchor_version(session, v, chain, store)
    assert v.state == VersionState.ANCHOR_PENDING
    assert chain.gas_multipliers == [1.0, 1.25, 1.5625]
    assert "attempt 3" in v.anchor_error

    retry_anchor(session, v)
    assert v.state == VersionState.ANCHORING
    run_anchoring(session, chain, store)
    assert v.state == VersionState.ANCHORED


def test_transient_failure_recovers_within_three_attempts(session, store, llm):
    v = _published(session, store, llm)
    chain = FakeChain(fail_times=2)
    anchor_version(session, v, chain, store)
    assert v.state == VersionState.ANCHORED and len(chain.gas_multipliers) == 3


def test_already_anchored_slot_with_our_hash_is_recorded_not_resent(session, store, llm):
    v = _published(session, store, llm)
    chain = FakeChain()
    chain.anchor(103, 1, v.doc_hash, clause_root_for(v), 1.0)  # e.g. worker crashed after sending
    anchor_version(session, v, chain, store)
    assert v.state == VersionState.ANCHORED and v.anchor_tx == chain.txs[(103, 1)]


def test_slot_holding_a_different_hash_is_flagged(session, store, llm):
    v = _published(session, store, llm)
    chain = FakeChain()
    chain.anchor(103, 1, "11" * 32, "22" * 32, 1.0)
    anchor_version(session, v, chain, store)
    assert v.state == VersionState.ANCHOR_PENDING and "different hash" in v.anchor_error


def test_unregistered_key_is_not_retried(session, store, llm):
    v = _published(session, store, llm)
    chain = FakeChain()
    chain.authorised = False
    anchor_version(session, v, chain, store)
    assert v.state == VersionState.ANCHOR_PENDING and len(chain.gas_multipliers) == 1


def test_find_anchor_tx_walks_back_from_latest_in_provider_sized_windows(env):
    from types import SimpleNamespace

    from clausetrail.chain import anchor as anchor_mod

    settings = env.model_copy(update={"policy_anchor_address": "0x" + "ab" * 20, "policy_anchor_deploy_block": 1000, "anchor_private_key": ""})
    client = anchor_mod.Web3ChainClient(settings, rpc_urls=["http://unused.test"])
    head, written = 1000 + 2 * anchor_mod.LOG_WINDOW + 10, 1005
    calls: list[tuple] = []

    def get_logs(argument_filters, from_block, to_block):
        calls.append((from_block, to_block))
        top = head if to_block == "latest" else to_block
        return [{"transactionHash": bytes.fromhex("12" * 32)}] if from_block <= written <= top else []

    anchored = SimpleNamespace(get_logs=get_logs)
    client._connect = lambda: SimpleNamespace(eth=SimpleNamespace(block_number=head))
    client._contract = lambda w3: SimpleNamespace(events=SimpleNamespace(Anchored=anchored))
    assert client.find_anchor_tx(201, 1) == "0x" + "12" * 32
    # newest window ends at "latest" (a load-balanced node may be a block behind), none is wider than the cap
    assert calls[0][1] == "latest" and calls[-1][0] == 1000 and len(calls) == 3
    assert all((top if top != "latest" else head) - low + 1 <= anchor_mod.LOG_WINDOW for low, top in calls)
