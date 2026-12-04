const hre = require("hardhat");
const fs = require("fs");
const path = require("path");

async function main() {
  console.log(`Deploying HoneyTraceability contract to network: ${hre.network.name}...`);

  const HoneyTraceability = await hre.ethers.getContractFactory("HoneyTraceability");
  const contract = await HoneyTraceability.deploy();
  await contract.waitForDeployment();

  const contractAddress = await contract.getAddress();
  const deployTx = contract.deploymentTransaction();

  console.log(`HoneyTraceability deployed to: ${contractAddress}`);
  if (deployTx) {
    console.log(`Deployment transaction hash: ${deployTx.hash}`);
  }

  // Export deployment metadata and compiled ABI for ethersBridge.js & backend
  const artifact = await hre.artifacts.readArtifact("HoneyTraceability");
  const deploymentInfo = {
    contractName: "HoneyTraceability",
    address: contractAddress,
    network: hre.network.name,
    chainId: Number(hre.network.config.chainId || 31337),
    deploymentTxHash: deployTx ? deployTx.hash : null,
    deployedAt: new Date().toISOString(),
    abi: artifact.abi,
  };

  const outPath = path.join(__dirname, "..", "deployedContract.json");
  fs.writeFileSync(outPath, JSON.stringify(deploymentInfo, null, 2));
  console.log(`Saved ABI and contract metadata to: ${outPath}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
