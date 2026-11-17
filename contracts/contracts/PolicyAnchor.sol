// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title PolicyAnchor
/// @notice Append-only register of ClauseTrail policy-version fingerprints.
///         Each (serviceId, versionNo) slot holds the SHA-256 hash of the
///         normalised document, the Merkle root of its clause hashes and the
///         block timestamp at which it was written. A slot can be written once,
///         and only by the registered anchoring key.
contract PolicyAnchor {
    struct Anchor {
        bytes32 docHash;
        bytes32 clauseRoot;
        uint64 blockTime;
    }

    /// @notice Account that may rotate the anchoring key.
    address public immutable owner;

    /// @notice The only account allowed to call anchor().
    address public anchorKey;

    mapping(uint256 => mapping(uint256 => Anchor)) private _anchors;

    event Anchored(
        uint256 indexed serviceId,
        uint256 indexed versionNo,
        bytes32 docHash,
        bytes32 clauseRoot,
        uint64 blockTime
    );

    event AnchorKeyRotated(address indexed previousKey, address indexed newKey);

    error NotAuthorised();
    error AlreadyAnchored(uint256 serviceId, uint256 versionNo);
    error EmptyHash();
    error ZeroAddress();

    constructor(address initialAnchorKey) {
        if (initialAnchorKey == address(0)) revert ZeroAddress();
        owner = msg.sender;
        anchorKey = initialAnchorKey;
        emit AnchorKeyRotated(address(0), initialAnchorKey);
    }

    /// @notice Record the fingerprint of one policy version. Empty -> Anchored, never back.
    function anchor(uint256 serviceId, uint256 versionNo, bytes32 docHash, bytes32 clauseRoot) external {
        if (msg.sender != anchorKey) revert NotAuthorised();
        if (docHash == bytes32(0) || clauseRoot == bytes32(0)) revert EmptyHash();

        Anchor storage slot = _anchors[serviceId][versionNo];
        if (slot.blockTime != 0) revert AlreadyAnchored(serviceId, versionNo);

        uint64 ts = uint64(block.timestamp);
        slot.docHash = docHash;
        slot.clauseRoot = clauseRoot;
        slot.blockTime = ts;

        emit Anchored(serviceId, versionNo, docHash, clauseRoot, ts);
    }

    /// @notice Read an anchor. blockTime == 0 means the slot is still empty.
    function getAnchor(uint256 serviceId, uint256 versionNo)
        external
        view
        returns (bytes32 docHash, bytes32 clauseRoot, uint64 blockTime)
    {
        Anchor storage slot = _anchors[serviceId][versionNo];
        return (slot.docHash, slot.clauseRoot, slot.blockTime);
    }

    /// @notice Replace the anchoring key, e.g. after a suspected leak.
    function setAnchorKey(address newKey) external {
        if (msg.sender != owner) revert NotAuthorised();
        if (newKey == address(0)) revert ZeroAddress();
        emit AnchorKeyRotated(anchorKey, newKey);
        anchorKey = newKey;
    }
}
