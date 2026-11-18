"""Anchoring worker: Merkle root of the clause hashes -> PolicyAnchor.anchor() on Sepolia.

A failed transaction is retried with a higher gas price, up to 3 transactions;
after that the version is flagged ``anchor_pending`` until an operator retries.
A second RPC provider is used when the first one is unreachable.
"""

from __future__ import annotations

import json
import logging
import time
from dataclasses import dataclass
from datetime import datetime, timezone
from importlib import resources
from typing import Protocol

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..config import Settings, get_settings
from ..graph.namespaces import iris
from ..graph.rdf import AnchorData, anchor_triples
from ..graph.store import GraphStore
from ..models import PolicyVersion, VersionState, utcnow
from .merkle import merkle_root

log = logging.getLogger(__name__)

LOG_WINDOW = 49_000  # blocks per eth_getLogs call (public Sepolia providers allow at most 50,000)


class AnchorError(Exception):
    pass


class AlreadyAnchored(AnchorError):
    pass


class NotAuthorised(AnchorError):
    pass


@dataclass
class AnchorReceipt:
    tx_hash: str
    block_number: int
    block_time: int  # unix seconds


@dataclass
class OnChainAnchor:
    doc_hash: str
    clause_root: str
    block_time: int

    @property
    def empty(self) -> bool:
        return self.block_time == 0


class ChainClient(Protocol):
    address: str
    chain_id: int

    def anchor(self, service_id: int, version_no: int, doc_hash: str, clause_root: str, gas_multiplier: float) -> AnchorReceipt: ...

    def get_anchor(self, service_id: int, version_no: int) -> OnChainAnchor: ...

    def find_anchor_tx(self, service_id: int, version_no: int) -> str | None: ...


def load_abi() -> list:
    return json.loads(resources.files("clausetrail.chain").joinpath("PolicyAnchor.abi.json").read_text(encoding="utf-8"))


def _b32(hex_str: str) -> bytes:
    raw = bytes.fromhex(hex_str.lower().removeprefix("0x"))
    if len(raw) != 32:
        raise ValueError("expected a 32-byte hash")
    return raw


class Web3ChainClient:
    """PolicyAnchor client over web3.py with a fallback RPC provider."""

    def __init__(self, settings: Settings | None = None, rpc_urls: list[str] | None = None) -> None:
        from eth_account import Account
        from web3 import Web3

        self.settings = settings or get_settings()
        if not self.settings.policy_anchor_address:
            raise AnchorError("POLICY_ANCHOR_ADDRESS is not configured")
        self.Web3 = Web3
        self.rpc_urls = [u for u in (rpc_urls or [self.settings.sepolia_rpc_url, self.settings.sepolia_rpc_url_fallback]) if u]
        self.address = Web3.to_checksum_address(self.settings.policy_anchor_address)
        self.chain_id = self.settings.chain_id
        self.account = Account.from_key(self.settings.anchor_private_key) if self.settings.anchor_private_key else None
        self.abi = load_abi()
        self._error_selectors = self._selectors()

    def _selectors(self) -> dict[str, str]:
        out = {}
        for item in self.abi:
            if item.get("type") == "error":
                sig = f"{item['name']}({','.join(i['type'] for i in item.get('inputs', []))})"
                out["0x" + self.Web3.keccak(text=sig)[:4].hex().removeprefix("0x")] = item["name"]
        return out

    def _connect(self):
        last = None
        for url in self.rpc_urls:
            w3 = self.Web3(self.Web3.HTTPProvider(url, request_kwargs={"timeout": 30}))
            try:
                if w3.is_connected():
                    return w3
            except Exception as exc:  # pragma: no cover - network
                last = exc
            log.warning("RPC %s unreachable, trying the next provider", url)
        raise AnchorError(f"no RPC provider reachable ({last})")

    def _contract(self, w3):
        return w3.eth.contract(address=self.address, abi=self.abi)

    def _decode_revert(self, exc: Exception) -> Exception:
        text = str(exc)
        data = getattr(exc, "data", None)
        blob = (data if isinstance(data, str) else "") + " " + text
        for selector, name in self._error_selectors.items():
            if selector in blob or name in blob:
                if name == "AlreadyAnchored":
                    return AlreadyAnchored(text)
                if name == "NotAuthorised":
                    return NotAuthorised(text)
                return AnchorError(f"{name}: {text}")
        return AnchorError(text)

    def anchor(self, service_id: int, version_no: int, doc_hash: str, clause_root: str, gas_multiplier: float) -> AnchorReceipt:
        try:
            return self._anchor(service_id, version_no, doc_hash, clause_root, gas_multiplier)
        except AnchorError:
            raise
        except Exception as exc:  # RPC trouble at any step is a failed attempt, never a crash of the worker;
            raise AnchorError(f"{type(exc).__name__}: {exc}") from exc  # a mined tx is found again next time

    def _anchor(self, service_id: int, version_no: int, doc_hash: str, clause_root: str, gas_multiplier: float) -> AnchorReceipt:
        if self.account is None:
            raise AnchorError("ANCHOR_PRIVATE_KEY is not configured")
        w3 = self._connect()
        contract = self._contract(w3)
        fn = contract.functions.anchor(service_id, version_no, _b32(doc_hash), _b32(clause_root))
        sender = self.account.address
        try:
            fn.call({"from": sender})  # surfaces AlreadyAnchored / NotAuthorised before paying gas
            gas = int(fn.estimate_gas({"from": sender}) * 1.2)
        except Exception as exc:
            raise self._decode_revert(exc) from exc
        latest = w3.eth.get_block("latest")
        base_fee = latest.get("baseFeePerGas", w3.eth.gas_price)
        try:
            priority = w3.eth.max_priority_fee
        except Exception:  # pragma: no cover - some nodes lack the method
            priority = w3.to_wei(1, "gwei")
        priority = int(priority * gas_multiplier)
        tx = fn.build_transaction(
            {
                "from": sender,
                "nonce": w3.eth.get_transaction_count(sender, "pending"),
                "gas": gas,
                "maxPriorityFeePerGas": priority,
                "maxFeePerGas": int((2 * base_fee) * gas_multiplier) + priority,
                "chainId": w3.eth.chain_id,
            }
        )
        signed = self.account.sign_transaction(tx)
        raw = getattr(signed, "raw_transaction", None) or getattr(signed, "rawTransaction")
        try:
            tx_hash = w3.eth.send_raw_transaction(raw)
            receipt = w3.eth.wait_for_transaction_receipt(tx_hash, timeout=self.settings.anchor_receipt_timeout_s)
        except Exception as exc:
            raise self._decode_revert(exc) from exc
        h = tx_hash.hex()
        h = h if h.startswith("0x") else "0x" + h
        if receipt["status"] != 1:
            raise AnchorError(f"transaction {h} reverted")
        # a load-balanced RPC provider may answer from a node that has not seen the new block yet
        for wait in (0, 2, 4, 8):
            time.sleep(wait)
            try:
                block = w3.eth.get_block(receipt["blockNumber"])
                return AnchorReceipt(h, receipt["blockNumber"], int(block["timestamp"]))
            except Exception as exc:  # pragma: no cover - network
                last = exc
        raise AnchorError(f"transaction {h} was mined but its block could not be read yet ({last})")

    def get_anchor(self, service_id: int, version_no: int) -> OnChainAnchor:
        w3 = self._connect()
        doc, root, ts = self._contract(w3).functions.getAnchor(service_id, version_no).call()
        return OnChainAnchor(bytes(doc).hex(), bytes(root).hex(), int(ts))

    def find_anchor_tx(self, service_id: int, version_no: int) -> str | None:
        """The transaction that wrote the slot, from its Anchored event (newest blocks first).

        Public RPC providers cap eth_getLogs at a range of blocks, so the search walks back in windows,
        no further than POLICY_ANCHOR_DEPLOY_BLOCK."""
        w3 = self._connect()
        event = self._contract(w3).events.Anchored
        start = max(0, self.settings.policy_anchor_deploy_block)
        head = high = w3.eth.block_number
        while high >= start:
            low = max(start, high - LOG_WINDOW + 1)
            # the newest window ends at "latest": behind a load balancer the next node's head may be a block
            # behind the number just read, and asking it for a later block is an error
            to_block = "latest" if high == head else high
            for attempt in (1, 2):
                try:
                    logs = event.get_logs(argument_filters={"serviceId": service_id, "versionNo": version_no}, from_block=low, to_block=to_block)
                    break
                except Exception as exc:  # pragma: no cover - network
                    log.warning("Anchored event lookup failed for blocks %s-%s (attempt %s): %s", low, to_block, attempt, exc)
                    if attempt == 2:
                        return None
                    time.sleep(2)
            if logs:
                h = logs[0]["transactionHash"].hex()
                return h if h.startswith("0x") else "0x" + h
            high = low - 1
        return None


# ------------------------------------------------------------------ worker

def clause_root_for(version: PolicyVersion) -> str:
    hashes = [c.clause_hash for c in sorted(version.clauses, key=lambda c: c.position) if c.review_status != "rejected"]
    return merkle_root(hashes)


def _record(session: Session, version: PolicyVersion, store: GraphStore, chain: ChainClient, tx_hash: str, block_time: int) -> None:
    service = version.service
    version.anchor_tx = tx_hash.lower()
    version.anchor_block_time = datetime.fromtimestamp(block_time, tz=timezone.utc)
    version.anchor_error = ""
    version.transition(VersionState.ANCHORED)
    data = AnchorData(
        service_id=service.id,
        slug=service.slug,
        version_no=version.version_no,
        doc_hash=version.doc_hash,
        clause_root=version.clause_root or "",
        tx_hash=version.anchor_tx,
        block_time=version.anchor_block_time,
        chain_id=chain.chain_id,
        contract_address=chain.address,
    )
    with store.transaction():
        store.add_to_graph(iris.version_graph(service.slug, version.version_no), anchor_triples(data))
    session.flush()


def anchor_version(session: Session, version: PolicyVersion, chain: ChainClient, store: GraphStore, settings: Settings | None = None) -> PolicyVersion:
    settings = settings or get_settings()
    if version.state == VersionState.PUBLISHED:
        version.transition(VersionState.ANCHORING)
    if version.state != VersionState.ANCHORING:
        raise AnchorError(f"version {version.id} is {version.status}, not waiting for anchoring")
    version.clause_root = clause_root_for(version)
    session.flush()
    service = version.service

    errors = []
    for attempt in range(1, settings.anchor_max_attempts + 1):
        multiplier = settings.anchor_gas_bump ** (attempt - 1)
        version.anchor_attempts += 1
        try:
            receipt = chain.anchor(service.id, version.version_no, version.doc_hash, version.clause_root, multiplier)
        except AlreadyAnchored:
            # e.g. the process stopped between sending and saving, or the demo was reset: the slot is
            # written once, so the same fingerprint means "already anchored" and is recorded with the
            # original transaction; a different one is a real conflict and must stay visible
            try:
                onchain = chain.get_anchor(service.id, version.version_no)
                same = onchain.doc_hash == version.doc_hash and onchain.clause_root == version.clause_root
                tx = (chain.find_anchor_tx(service.id, version.version_no) or "") if same else ""
            except Exception as exc:  # pragma: no cover - network
                errors.append(f"the slot is already written but could not be read: {exc}")
                break
            if same:
                if tx:
                    _record(session, version, store, chain, tx, onchain.block_time)
                    log.info("%s v%s was already anchored with the same hashes in %s", service.slug, version.version_no, tx)
                    return version
                errors.append("slot already anchored with our hashes but the transaction could not be found")
            else:
                errors.append("slot already holds a different hash on chain")
                log.error("%s v%s: the on-chain slot holds a different fingerprint than this version", service.slug, version.version_no)
            break  # retrying cannot help
        except NotAuthorised as exc:
            errors.append(f"anchoring key is not the registered key: {exc}")
            break
        except AnchorError as exc:
            errors.append(f"attempt {attempt} (gas x{multiplier:.2f}): {exc}")
            log.warning("anchoring v%s of %s failed: %s", version.version_no, service.slug, exc)
            continue
        _record(session, version, store, chain, receipt.tx_hash, receipt.block_time)
        log.info("anchored %s v%s in %s", service.slug, version.version_no, receipt.tx_hash)
        return version

    version.anchor_error = "\n".join(errors)
    version.transition(VersionState.ANCHOR_PENDING)
    session.flush()
    return version


def run_anchoring(session: Session, chain: ChainClient, store: GraphStore) -> list[PolicyVersion]:
    versions = list(
        session.scalars(
            select(PolicyVersion)
            .where(PolicyVersion.status.in_([VersionState.PUBLISHED.value, VersionState.ANCHORING.value]))
            .order_by(PolicyVersion.published_at)
        )
    )
    return [anchor_version(session, v, chain, store) for v in versions]


def retry_anchor(session: Session, version: PolicyVersion) -> PolicyVersion:
    """Manual retry by an operator: AnchorPending -> Anchoring."""
    version.transition(VersionState.ANCHORING)
    version.anchor_error = ""
    session.flush()
    return version


def verify_published(session: Session, chain: ChainClient) -> list[dict]:
    """Objective check: re-read every anchored version on chain and compare hashes."""
    rows = []
    for v in session.scalars(select(PolicyVersion).where(PolicyVersion.anchor_tx.is_not(None))):
        onchain = chain.get_anchor(v.service_id, v.version_no)
        rows.append(
            {
                "service": v.service.slug,
                "versionNo": v.version_no,
                "match": (not onchain.empty) and onchain.doc_hash == v.doc_hash and onchain.clause_root == v.clause_root,
            }
        )
    return rows


__all__ = [
    "AnchorError", "AlreadyAnchored", "NotAuthorised", "AnchorReceipt", "OnChainAnchor", "ChainClient",
    "Web3ChainClient", "anchor_version", "run_anchoring", "retry_anchor", "clause_root_for", "verify_published", "utcnow",
]
