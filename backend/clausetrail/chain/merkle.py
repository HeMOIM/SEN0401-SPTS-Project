"""Merkle tree over a version's clause hashes (SHA-256).

Leaves are the clause hashes in clause order. To rule out second-preimage tricks
leaves and inner nodes are domain-separated:

    leaf = sha256(0x00 || clause_hash)
    node = sha256(0x01 || left || right)

An odd node at the end of a level is promoted unchanged to the next level. The
root is anchored on chain; a proof lets anyone show that one clause belonged to
a version without revealing the rest of the document.
"""

from __future__ import annotations

import hashlib

LEAF_PREFIX = b"\x00"
NODE_PREFIX = b"\x01"


def _sha(data: bytes) -> bytes:
    return hashlib.sha256(data).digest()


def leaf_hash(clause_hash_hex: str) -> bytes:
    return _sha(LEAF_PREFIX + bytes.fromhex(clause_hash_hex))


def node_hash(left: bytes, right: bytes) -> bytes:
    return _sha(NODE_PREFIX + left + right)


def _levels(clause_hashes: list[str]) -> list[list[bytes]]:
    if not clause_hashes:
        raise ValueError("a Merkle tree needs at least one clause")
    level = [leaf_hash(h) for h in clause_hashes]
    levels = [level]
    while len(level) > 1:
        nxt = [node_hash(level[i], level[i + 1]) for i in range(0, len(level) - 1, 2)]
        if len(level) % 2:
            nxt.append(level[-1])
        levels.append(nxt)
        level = nxt
    return levels


def merkle_root(clause_hashes: list[str]) -> str:
    return _levels(clause_hashes)[-1][0].hex()


def merkle_proof(clause_hashes: list[str], index: int) -> list[dict]:
    """Sibling path from leaf ``index`` to the root: [{"side": "left"|"right", "hash": hex}, ...]."""
    levels = _levels(clause_hashes)
    if not 0 <= index < len(clause_hashes):
        raise IndexError(index)
    proof = []
    for level in levels[:-1]:
        sibling = index ^ 1
        if sibling < len(level):
            proof.append({"side": "left" if sibling < index else "right", "hash": level[sibling].hex()})
        index //= 2
    return proof


def verify_proof(clause_hash_hex: str, proof: list[dict], root_hex: str) -> bool:
    node = leaf_hash(clause_hash_hex)
    for step in proof:
        sibling = bytes.fromhex(step["hash"])
        node = node_hash(sibling, node) if step["side"] == "left" else node_hash(node, sibling)
    return node.hex() == root_hex.lower().removeprefix("0x")
