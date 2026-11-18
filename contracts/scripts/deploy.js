// Deploys PolicyAnchor and writes deployments/<network>.json (or deployments/<DEPLOYMENT_NAME>.json,
// e.g. DEPLOYMENT_NAME=sepolia-demo for the separate contract of the demo with fictional apps).
// Needs ANCHOR_ADDRESS (the registered anchoring key) in the environment.
const fs = require("fs");
const path = require("path");
const hre = require("hardhat");

async function main() {
  const { ethers, network } = hre;
  const [deployer] = await ethers.getSigners();
  let anchorKey = process.env.ANCHOR_ADDRESS;
  if (!anchorKey) {
    if (network.name === "sepolia") throw new Error("ANCHOR_ADDRESS is not set");
    anchorKey = (await ethers.getSigners())[1].address; // local default: account #1
  }

  console.log(`network      ${network.name}`);
  console.log(`deployer     ${deployer.address}`);
  console.log(`anchor key   ${anchorKey}`);

  const PolicyAnchor = await ethers.getContractFactory("PolicyAnchor");
  const contract = await PolicyAnchor.deploy(anchorKey);
  const deployTx = contract.deploymentTransaction();
  await contract.waitForDeployment();
  const receipt = await deployTx.wait(network.name === "sepolia" ? 5 : 1);
  const address = await contract.getAddress();
  const chainId = Number((await ethers.provider.getNetwork()).chainId);

  const record = {
    network: network.name,
    chainId,
    address,
    owner: deployer.address,
    anchorKey,
    deployTx: deployTx.hash,
    blockNumber: receipt.blockNumber,
    deployedAt: new Date().toISOString(),
  };
  const outDir = path.join(__dirname, "..", "deployments");
  fs.mkdirSync(outDir, { recursive: true });
  const name = process.env.DEPLOYMENT_NAME || network.name;
  fs.writeFileSync(path.join(outDir, `${name}.json`), JSON.stringify(record, null, 2) + "\n");
  console.log(`PolicyAnchor ${address}`);

  if (network.name === "sepolia") {
    // Etherscan needs a moment to index new bytecode, so retry a few times.
    for (let attempt = 1; attempt <= 5; attempt++) {
      try {
        await hre.run("verify:verify", { address, constructorArguments: [anchorKey] });
        break;
      } catch (err) {
        if (/already verified/i.test(err.message)) break;
        console.log(`verification attempt ${attempt} failed: ${err.message.split("\n")[0]}`);
        if (attempt === 5) console.log(`run later: npx hardhat verify --network sepolia ${address} ${anchorKey}`);
        else await new Promise((r) => setTimeout(r, 20000));
      }
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
