// Copies the compiled PolicyAnchor ABI to the backend and the web app.
const fs = require("fs");
const path = require("path");

const artifact = require("../artifacts/contracts/PolicyAnchor.sol/PolicyAnchor.json");
const abi = JSON.stringify(artifact.abi, null, 2) + "\n";
const targets = [
  path.join(__dirname, "..", "abi", "PolicyAnchor.json"),
  path.join(__dirname, "..", "..", "backend", "clausetrail", "chain", "PolicyAnchor.abi.json"),
  path.join(__dirname, "..", "..", "frontend", "src", "lib", "PolicyAnchor.abi.json"),
];
for (const target of targets) {
  if (!fs.existsSync(path.dirname(target))) continue;
  fs.writeFileSync(target, abi);
  console.log(`wrote ${path.relative(path.join(__dirname, "..", ".."), target)}`);
}
