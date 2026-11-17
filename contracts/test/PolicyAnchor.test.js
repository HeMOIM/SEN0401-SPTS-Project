const { expect } = require("chai");
const { ethers } = require("hardhat");
const { loadFixture } = require("@nomicfoundation/hardhat-toolbox/network-helpers");

const sha = (s) => ethers.sha256(ethers.toUtf8Bytes(s));

describe("PolicyAnchor", function () {
  async function deploy() {
    const [owner, anchorer, stranger, newAnchorer] = await ethers.getSigners();
    const PolicyAnchor = await ethers.getContractFactory("PolicyAnchor");
    const contract = await PolicyAnchor.deploy(anchorer.address);
    await contract.waitForDeployment();
    return { contract, owner, anchorer, stranger, newAnchorer };
  }

  const docHash = sha("normalised policy text v7");
  const clauseRoot = sha("clause merkle root v7");

  it("registers the deployer as owner and the given anchoring key", async function () {
    const { contract, owner, anchorer } = await loadFixture(deploy);
    expect(await contract.owner()).to.equal(owner.address);
    expect(await contract.anchorKey()).to.equal(anchorer.address);
  });

  it("anchors a version from the registered key and emits Anchored", async function () {
    const { contract, anchorer } = await loadFixture(deploy);
    const tx = await contract.connect(anchorer).anchor(3, 7, docHash, clauseRoot);
    const receipt = await tx.wait();
    const block = await ethers.provider.getBlock(receipt.blockNumber);

    await expect(tx)
      .to.emit(contract, "Anchored")
      .withArgs(3, 7, docHash, clauseRoot, block.timestamp);

    const [storedDoc, storedRoot, blockTime] = await contract.getAnchor(3, 7);
    expect(storedDoc).to.equal(docHash);
    expect(storedRoot).to.equal(clauseRoot);
    expect(blockTime).to.equal(block.timestamp);
  });

  it("reverts with NotAuthorised when another address calls anchor()", async function () {
    const { contract, stranger, owner } = await loadFixture(deploy);
    await expect(contract.connect(stranger).anchor(3, 7, docHash, clauseRoot))
      .to.be.revertedWithCustomError(contract, "NotAuthorised");
    // not even the owner may write anchors
    await expect(contract.connect(owner).anchor(3, 7, docHash, clauseRoot))
      .to.be.revertedWithCustomError(contract, "NotAuthorised");
    const [, , blockTime] = await contract.getAnchor(3, 7);
    expect(blockTime).to.equal(0);
  });

  it("reverts with AlreadyAnchored on a second anchor and keeps the first one", async function () {
    const { contract, anchorer } = await loadFixture(deploy);
    await (await contract.connect(anchorer).anchor(3, 7, docHash, clauseRoot)).wait();
    const before = await contract.getAnchor(3, 7);

    await expect(contract.connect(anchorer).anchor(3, 7, sha("forged"), sha("forged root")))
      .to.be.revertedWithCustomError(contract, "AlreadyAnchored")
      .withArgs(3, 7);

    const after = await contract.getAnchor(3, 7);
    expect(after[0]).to.equal(before[0]);
    expect(after[1]).to.equal(before[1]);
    expect(after[2]).to.equal(before[2]);
  });

  it("keeps slots independent per service and version", async function () {
    const { contract, anchorer } = await loadFixture(deploy);
    await (await contract.connect(anchorer).anchor(3, 7, docHash, clauseRoot)).wait();
    await (await contract.connect(anchorer).anchor(3, 8, sha("v8"), sha("root v8"))).wait();
    await (await contract.connect(anchorer).anchor(4, 7, sha("other"), sha("root other"))).wait();
    expect((await contract.getAnchor(3, 8))[0]).to.equal(sha("v8"));
    expect((await contract.getAnchor(4, 7))[0]).to.equal(sha("other"));
    expect((await contract.getAnchor(3, 7))[0]).to.equal(docHash);
  });

  it("rejects empty hashes", async function () {
    const { contract, anchorer } = await loadFixture(deploy);
    await expect(contract.connect(anchorer).anchor(1, 1, ethers.ZeroHash, clauseRoot))
      .to.be.revertedWithCustomError(contract, "EmptyHash");
    await expect(contract.connect(anchorer).anchor(1, 1, docHash, ethers.ZeroHash))
      .to.be.revertedWithCustomError(contract, "EmptyHash");
  });

  it("returns an empty slot for versions that were never anchored", async function () {
    const { contract } = await loadFixture(deploy);
    const [d, r, t] = await contract.getAnchor(9, 1);
    expect(d).to.equal(ethers.ZeroHash);
    expect(r).to.equal(ethers.ZeroHash);
    expect(t).to.equal(0);
  });

  it("lets only the owner rotate the anchoring key", async function () {
    const { contract, owner, anchorer, stranger, newAnchorer } = await loadFixture(deploy);

    await expect(contract.connect(stranger).setAnchorKey(stranger.address))
      .to.be.revertedWithCustomError(contract, "NotAuthorised");
    await expect(contract.connect(anchorer).setAnchorKey(stranger.address))
      .to.be.revertedWithCustomError(contract, "NotAuthorised");

    await expect(contract.connect(owner).setAnchorKey(newAnchorer.address))
      .to.emit(contract, "AnchorKeyRotated")
      .withArgs(anchorer.address, newAnchorer.address);

    await expect(contract.connect(anchorer).anchor(1, 1, docHash, clauseRoot))
      .to.be.revertedWithCustomError(contract, "NotAuthorised");
    await expect(contract.connect(newAnchorer).anchor(1, 1, docHash, clauseRoot))
      .to.emit(contract, "Anchored");
  });

  it("refuses the zero address as anchoring key", async function () {
    const { contract, owner } = await loadFixture(deploy);
    await expect(contract.connect(owner).setAnchorKey(ethers.ZeroAddress))
      .to.be.revertedWithCustomError(contract, "ZeroAddress");
    const PolicyAnchor = await ethers.getContractFactory("PolicyAnchor");
    await expect(PolicyAnchor.deploy(ethers.ZeroAddress))
      .to.be.revertedWithCustomError(contract, "ZeroAddress");
  });

  it("anchors for well under 100k gas", async function () {
    const { contract, anchorer } = await loadFixture(deploy);
    const tx = await contract.connect(anchorer).anchor(3, 7, docHash, clauseRoot);
    const receipt = await tx.wait();
    expect(receipt.gasUsed).to.be.lessThan(100000n);
  });
});
