// Rotates the registered anchoring key. Owner only.
// Usage: NEW_ANCHOR_ADDRESS=0x... npx hardhat run scripts/rotate-anchor-key.js --network sepolia
const fs = require("fs");
const path = require("path");
const hre = require("hardhat");

async function main() {
  const { ethers, network } = hre;
  const newKey = process.env.NEW_ANCHOR_ADDRESS;
  if (!newKey) throw new Error("NEW_ANCHOR_ADDRESS is not set");
  const file = path.join(__dirname, "..", "deployments", `${network.name}.json`);
  const deployment = JSON.parse(fs.readFileSync(file, "utf8"));
  const contract = await ethers.getContractAt("PolicyAnchor", deployment.address);
  const tx = await contract.setAnchorKey(newKey);
  await tx.wait();
  deployment.anchorKey = newKey;
  fs.writeFileSync(file, JSON.stringify(deployment, null, 2) + "\n");
  console.log(`anchor key rotated to ${newKey} in tx ${tx.hash}`);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
