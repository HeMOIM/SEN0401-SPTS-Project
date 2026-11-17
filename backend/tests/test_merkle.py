from __future__ import annotations

import hashlib
import random

import pytest

from clausetrail.chain.merkle import leaf_hash, merkle_proof, merkle_root, node_hash, verify_proof


def h(s: str) -> str:
    return hashlib.sha256(s.encode()).hexdigest()


def test_single_leaf_root_is_the_leaf_hash():
    assert merkle_root([h("a")]) == leaf_hash(h("a")).hex()


def test_root_of_three_promotes_the_odd_node():
    a, b, c = (leaf_hash(h(x)) for x in "abc")
    assert merkle_root([h("a"), h("b"), h("c")]) == node_hash(node_hash(a, b), c).hex()


@pytest.mark.parametrize("n", [1, 2, 3, 4, 5, 8, 13, 41])
def test_every_clause_has_a_valid_proof(n):
    hashes = [h(f"clause {i}") for i in range(n)]
    root = merkle_root(hashes)
    for i in range(n):
        assert verify_proof(hashes[i], merkle_proof(hashes, i), root)


def test_proof_fails_for_edited_clause_or_wrong_root():
    hashes = [h(f"clause {i}") for i in range(7)]
    root = merkle_root(hashes)
    proof = merkle_proof(hashes, 3)
    assert not verify_proof(h("clause 3 edited"), proof, root)
    assert not verify_proof(hashes[3], proof, merkle_root(hashes[:6]))


def test_root_depends_on_order_and_content():
    hashes = [h(f"c{i}") for i in range(6)]
    shuffled = hashes[:]
    random.Random(1).shuffle(shuffled)
    assert merkle_root(hashes) != merkle_root(shuffled)
    with pytest.raises(ValueError):
        merkle_root([])


def test_inner_node_cannot_pose_as_leaf():
    a, b = h("a"), h("b")
    inner = node_hash(leaf_hash(a), leaf_hash(b)).hex()
    assert merkle_root([inner]) != merkle_root([a, b])
