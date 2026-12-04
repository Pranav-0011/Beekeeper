const fs = require("fs");
const path = require("path");
const { ethers } = require("ethers");

// Load root .env if present (never expose private keys outside server environment)
require("dotenv").config({ path: path.resolve(__dirname, "..", ".env") });

const DEFAULT_CONTRACT_ABI = [
  "function registerBatch(string _batchId, string _recordHash, address _beekeeperWallet, string _beekeeperName, string _apiaryId, string _honeyVariety, uint256 _harvestTimestamp, uint256 _harvestQuantityKg) external",
  "function verifyBatch(string _batchId, string _computedHash) external view returns (bool isValid, string onChainHash, address beekeeperWallet, uint256 registrationTimestamp, string currentStage)",
  "function getBatch(string _batchId) external view returns (string batchId, string recordHash, address beekeeperWallet, address registeredBy, string beekeeperName, string apiaryId, string honeyVariety, uint256 harvestTimestamp, uint256 harvestQuantityKg, uint256 registrationTimestamp, string currentStage)",
  "function addBatchEvent(string _batchId, string _eventType, string _description, string _actorName, string _location, string _metadataHash) external",
  "function getBatchEvents(string _batchId) external view returns (tuple(string eventType, string description, address actor, string actorName, string location, uint256 timestamp, string metadataHash)[])",
  "function authorizedRegistrants(address) external view returns (bool)",
  "event BatchRegistered(string indexed batchId, string recordHash, address indexed beekeeperWallet, address indexed registeredBy, string honeyVariety, uint256 harvestQuantityKg, uint256 registrationTimestamp)",
  "event BatchEventAdded(string indexed batchId, string eventType, address indexed actor, string actorName, string location, string metadataHash, uint256 timestamp)"
];

function loadAbi() {
  const artifactPath = path.resolve(__dirname, "artifacts", "contracts", "HoneyTraceability.sol", "HoneyTraceability.json");
  if (fs.existsSync(artifactPath)) {
    const parsed = JSON.parse(fs.readFileSync(artifactPath, "utf8"));
    if (Array.isArray(parsed.abi)) return parsed.abi;
  }
  const deployedPath = path.resolve(__dirname, "deployedContract.json");
  if (fs.existsSync(deployedPath)) {
    const parsed = JSON.parse(fs.readFileSync(deployedPath, "utf8"));
    if (Array.isArray(parsed.abi)) return parsed.abi;
  }
  return DEFAULT_CONTRACT_ABI;
}

function getConfiguration() {
  const rpcUrl = (process.env.SEPOLIA_RPC_URL || process.env.WEB3_RPC_URL || "").trim();
  const contractAddress = (process.env.CONTRACT_ADDRESS || "").trim();
  const privateKey = (process.env.BLOCKCHAIN_PRIVATE_KEY || "").trim();

  const missing = [];
  const invalid = [];

  if (!rpcUrl) {
    missing.push("SEPOLIA_RPC_URL (or WEB3_RPC_URL)");
  } else if (!/^https?:\/\/|^wss?:\/\//i.test(rpcUrl)) {
    invalid.push("SEPOLIA_RPC_URL must start with http://, https://, ws://, or wss://");
  }

  if (!contractAddress) {
    missing.push("CONTRACT_ADDRESS");
  } else if (!ethers.isAddress(contractAddress)) {
    invalid.push("CONTRACT_ADDRESS is not a valid Ethereum address (expected 0x + 40 hex chars)");
  }

  if (!privateKey) {
    missing.push("BLOCKCHAIN_PRIVATE_KEY");
  } else {
    const normalizedKey = privateKey.startsWith("0x") ? privateKey : `0x${privateKey}`;
    if (!/^0x[0-9a-fA-F]{64}$/.test(normalizedKey)) {
      invalid.push("BLOCKCHAIN_PRIVATE_KEY is invalid (expected 64 hex characters)");
    }
  }

  return { rpcUrl, contractAddress, privateKey, missing, invalid };
}

function getExplorerTxUrl(txHash, chainId) {
  if (!txHash) return null;
  if (Number(chainId) === 11155111) {
    return `https://sepolia.etherscan.io/tx/${txHash}`;
  }
  return `https://sepolia.etherscan.io/tx/${txHash}`;
}

function classifyBlockchainError(err) {
  const raw = err?.shortMessage || err?.reason || err?.message || String(err);
  const lower = raw.toLowerCase();

  if (lower.includes("batch id already registered")) {
    return {
      error_code: "DUPLICATE_BATCH_ID",
      error: "Duplicate Batch ID: This batch is already registered on the smart contract.",
    };
  }
  if (lower.includes("caller is not an authorized registrant")) {
    return {
      error_code: "UNAUTHORIZED_SIGNER",
      error: "Unauthorized Signer: Server wallet is not authorized on the HoneyTraceability smart contract.",
    };
  }
  if (lower.includes("invalid sha-256 hash length")) {
    return {
      error_code: "INVALID_BATCH_HASH",
      error: "Smart contract rejected batch hash: deterministic SHA-256 hex digest must be 64 characters.",
    };
  }
  if (err?.code === "INSUFFICIENT_FUNDS" || lower.includes("insufficient funds")) {
    return {
      error_code: "INSUFFICIENT_SEPOLIA_ETH",
      error: "Insufficient Sepolia ETH in the server signer wallet to cover transaction gas fees. Fund the wallet via a Sepolia faucet.",
    };
  }
  if (err?.code === "ACTION_REJECTED" || lower.includes("user rejected") || lower.includes("rejected")) {
    return {
      error_code: "TX_REJECTED",
      error: "Blockchain transaction was rejected before confirmation.",
    };
  }
  if (err?.code === "TIMEOUT" || lower.includes("timeout") || lower.includes("timed out")) {
    return {
      error_code: "TX_TIMEOUT",
      error: "Ethereum Sepolia RPC request or transaction confirmation timed out.",
    };
  }
  if (
    err?.code === "NETWORK_ERROR" ||
    err?.code === "SERVER_ERROR" ||
    lower.includes("could not coalesce") ||
    lower.includes("failed to detect network") ||
    lower.includes("enotfound") ||
    lower.includes("econnrefused") ||
    lower.includes("401") ||
    lower.includes("403")
  ) {
    return {
      error_code: "RPC_CONNECTION_FAILED",
      error: `Failed to connect to Ethereum Sepolia RPC endpoint (${raw}). Verify SEPOLIA_RPC_URL and API key.`,
    };
  }
  if (err?.code === "CALL_EXCEPTION") {
    return {
      error_code: "SMART_CONTRACT_ERROR",
      error: `Smart contract execution failed: ${err?.reason || raw}`,
    };
  }
  return {
    error_code: "TX_FAILED",
    error: raw,
  };
}

async function connectAndVerifyContract(cfg, requireWallet = false) {
  const provider = new ethers.JsonRpcProvider(cfg.rpcUrl);
  let network;
  try {
    network = await provider.getNetwork();
  } catch (err) {
    const classified = classifyBlockchainError(err);
    throw Object.assign(new Error(classified.error), { error_code: "RPC_CONNECTION_FAILED", configured: true });
  }

  const chainId = Number(network.chainId);
  const code = await provider.getCode(cfg.contractAddress);
  if (!code || code === "0x") {
    const err = new Error(
      `No HoneyTraceability contract bytecode found at ${cfg.contractAddress} on chain ID ${chainId}. Deploy the contract to Sepolia and set CONTRACT_ADDRESS.`
    );
    err.error_code = "CONTRACT_NOT_DEPLOYED";
    err.configured = false;
    throw err;
  }

  if (!requireWallet) {
    return { provider, network, chainId, wallet: null };
  }

  let wallet;
  try {
    const normalizedKey = cfg.privateKey.startsWith("0x") ? cfg.privateKey : `0x${cfg.privateKey}`;
    wallet = new ethers.Wallet(normalizedKey, provider);
  } catch {
    const err = new Error("Invalid BLOCKCHAIN_PRIVATE_KEY format in .env.");
    err.error_code = "INVALID_PRIVATE_KEY";
    err.configured = false;
    throw err;
  }

  const balanceWei = await provider.getBalance(wallet.address);
  if (balanceWei === 0n) {
    const err = new Error(
      `Insufficient Sepolia ETH: Server signer wallet ${wallet.address} has 0 ETH. Fund it from a Sepolia faucet before sending transactions.`
    );
    err.error_code = "INSUFFICIENT_SEPOLIA_ETH";
    err.configured = true;
    err.signer_address = wallet.address;
    throw err;
  }

  return { provider, network, chainId, wallet };
}

async function main() {
  const rawInput = fs.readFileSync(0, "utf8").trim();
  const req = rawInput ? JSON.parse(rawInput) : {};
  const action = req.action || "status";
  const cfg = getConfiguration();

  if (action === "status") {
    if (cfg.missing.length > 0 || cfg.invalid.length > 0) {
      console.log(JSON.stringify({
        configured: false,
        network: "Ethereum Sepolia Testnet",
        missing_config: cfg.missing,
        invalid_config: cfg.invalid,
        error_code: cfg.invalid.length > 0 ? "INVALID_CONFIG" : "MISSING_CONFIG",
        message: "Blockchain configuration is incomplete or invalid. Update .env with SEPOLIA_RPC_URL, CONTRACT_ADDRESS, and BLOCKCHAIN_PRIVATE_KEY."
      }));
      return;
    }

    try {
      const { provider, chainId, wallet } = await connectAndVerifyContract(cfg, true);
      const balanceWei = await provider.getBalance(wallet.address);
      console.log(JSON.stringify({
        configured: true,
        chain_id: chainId,
        network: chainId === 11155111 ? "Ethereum Sepolia Testnet" : `EVM Chain ${chainId}`,
        contract_address: cfg.contractAddress,
        signer_address: wallet.address,
        signer_balance_eth: ethers.formatEther(balanceWei),
        explorer_contract_url: chainId === 11155111 ? `https://sepolia.etherscan.io/address/${cfg.contractAddress}` : null
      }));
      return;
    } catch (err) {
      console.log(JSON.stringify({
        configured: Boolean(err.configured),
        network: "Ethereum Sepolia Testnet",
        error_code: err.error_code || "RPC_CONNECTION_FAILED",
        signer_address: err.signer_address || null,
        missing_config: err.error_code === "CONTRACT_NOT_DEPLOYED" ? [`Deploy HoneyTraceability.sol and update CONTRACT_ADDRESS`] : [],
        message: err.message
      }));
      return;
    }
  }

  // Read-only contract verification requires RPC URL + valid CONTRACT_ADDRESS
  if (!cfg.rpcUrl || !cfg.contractAddress || !ethers.isAddress(cfg.contractAddress)) {
    const readMissing = [];
    if (!cfg.rpcUrl) readMissing.push("SEPOLIA_RPC_URL (or WEB3_RPC_URL)");
    if (!cfg.contractAddress) readMissing.push("CONTRACT_ADDRESS");
    const errCode = cfg.contractAddress && !ethers.isAddress(cfg.contractAddress)
      ? "INVALID_CONTRACT_ADDRESS"
      : "MISSING_CONFIG";
    console.log(JSON.stringify({
      success: false,
      blockchain_status: "Failed",
      configured: false,
      error_code: errCode,
      missing_config: readMissing,
      error: errCode === "INVALID_CONTRACT_ADDRESS"
        ? "Invalid CONTRACT_ADDRESS format in .env (expected 0x + 40 hex chars)."
        : "Blockchain RPC URL or Contract Address is not configured."
    }));
    return;
  }

  const abi = loadAbi();

  if (action === "verifyBatch" || action === "getBatch") {
    try {
      const { provider, chainId } = await connectAndVerifyContract(cfg, false);
      const contract = new ethers.Contract(cfg.contractAddress, abi, provider);

      if (action === "verifyBatch") {
        const [isValid, onChainHash, beekeeperWallet, regTimestamp, currentStage] =
          await contract.verifyBatch(req.batch_id, req.computed_hash);
        console.log(JSON.stringify({
          success: true,
          is_valid: Boolean(isValid),
          on_chain_hash: onChainHash,
          beekeeper_wallet: beekeeperWallet,
          registration_timestamp: Number(regTimestamp),
          current_stage: currentStage,
          chain_id: chainId,
          network: chainId === 11155111 ? "Ethereum Sepolia Testnet" : `EVM Chain ${chainId}`
        }));
        return;
      }

      const res = await contract.getBatch(req.batch_id);
      const events = await contract.getBatchEvents(req.batch_id);
      console.log(JSON.stringify({
        success: true,
        batch: {
          batchId: res[0],
          recordHash: res[1],
          beekeeperWallet: res[2],
          registeredBy: res[3],
          beekeeperName: res[4],
          apiaryId: res[5],
          honeyVariety: res[6],
          harvestTimestamp: Number(res[7]),
          harvestQuantityKg: Number(res[8]),
          registrationTimestamp: Number(res[9]),
          currentStage: res[10]
        },
        events: events.map((ev) => ({
          eventType: ev[0],
          description: ev[1],
          actor: ev[2],
          actorName: ev[3],
          location: ev[4],
          timestamp: Number(ev[5]),
          metadataHash: ev[6]
        })),
        chain_id: chainId
      }));
      return;
    } catch (err) {
      const classified = classifyBlockchainError(err);
      console.log(JSON.stringify({
        success: false,
        blockchain_status: "Failed",
        configured: err.configured !== undefined ? Boolean(err.configured) : true,
        error_code: err.error_code || classified.error_code,
        error: err.error_code ? err.message : classified.error
      }));
      return;
    }
  }

  // Write operations require valid RPC, valid deployed CONTRACT_ADDRESS, and funded BLOCKCHAIN_PRIVATE_KEY
  if (cfg.missing.length > 0 || cfg.invalid.length > 0) {
    console.log(JSON.stringify({
      success: false,
      blockchain_status: "Failed",
      configured: false,
      error_code: cfg.invalid.length > 0 ? "INVALID_CONFIG" : "MISSING_CONFIG",
      missing_config: cfg.missing,
      invalid_config: cfg.invalid,
      error: [
        cfg.missing.length ? `Missing required blockchain configuration: ${cfg.missing.join(", ")}` : "",
        cfg.invalid.length ? `Invalid configuration: ${cfg.invalid.join("; ")}` : ""
      ].filter(Boolean).join(". ")
    }));
    return;
  }

  try {
    const { provider, chainId, wallet } = await connectAndVerifyContract(cfg, true);
    const contract = new ethers.Contract(cfg.contractAddress, abi, wallet);

    if (action === "registerBatch") {
      if (req.beekeeper_wallet && String(req.beekeeper_wallet).trim() && !ethers.isAddress(req.beekeeper_wallet.trim())) {
        console.log(JSON.stringify({
          success: false,
          blockchain_status: "Failed",
          configured: true,
          error_code: "INVALID_WALLET_ADDRESS",
          error: "Beekeeper wallet address is not a valid Ethereum 0x address."
        }));
        return;
      }

      const beekeeperWallet = req.beekeeper_wallet && ethers.isAddress(req.beekeeper_wallet)
        ? req.beekeeper_wallet
        : wallet.address;

      const tx = await contract.registerBatch(
        String(req.batch_id),
        String(req.record_hash),
        beekeeperWallet,
        String(req.beekeeper_name),
        String(req.apiary_id),
        String(req.honey_variety),
        BigInt(req.harvest_timestamp || Math.floor(Date.now() / 1000)),
        BigInt(Math.max(1, Math.round(Number(req.harvest_quantity_kg || 1))))
      );

      const receipt = await tx.wait(1);
      if (!receipt || receipt.status !== 1) {
        console.log(JSON.stringify({
          success: false,
          blockchain_status: "Failed",
          configured: true,
          error_code: "TX_FAILED",
          transaction_hash: receipt ? receipt.hash : tx.hash,
          error: "Blockchain transaction reverted during execution (receipt status 0)."
        }));
        return;
      }

      const block = await provider.getBlock(receipt.blockNumber);
      console.log(JSON.stringify({
        success: true,
        blockchain_status: "Confirmed",
        transaction_hash: receipt.hash,
        block_number: receipt.blockNumber,
        gas_used: receipt.gasUsed ? receipt.gasUsed.toString() : null,
        contract_address: cfg.contractAddress,
        wallet_address: beekeeperWallet,
        signer_address: wallet.address,
        registration_timestamp: block ? Number(block.timestamp) : Math.floor(Date.now() / 1000),
        chain_id: chainId,
        network: chainId === 11155111 ? "Ethereum Sepolia Testnet" : `EVM Chain ${chainId}`,
        explorer_url: getExplorerTxUrl(receipt.hash, chainId)
      }));
      return;
    }

    if (action === "addBatchEvent") {
      const tx = await contract.addBatchEvent(
        String(req.batch_id),
        String(req.event_type),
        String(req.description),
        String(req.actor_name),
        String(req.location),
        String(req.metadata_hash || "")
      );

      const receipt = await tx.wait(1);
      if (!receipt || receipt.status !== 1) {
        console.log(JSON.stringify({
          success: false,
          blockchain_status: "Failed",
          configured: true,
          error_code: "TX_FAILED",
          transaction_hash: receipt ? receipt.hash : tx.hash,
          error: "Event transaction failed on-chain (receipt status 0)."
        }));
        return;
      }

      console.log(JSON.stringify({
        success: true,
        blockchain_status: "Confirmed",
        transaction_hash: receipt.hash,
        block_number: receipt.blockNumber,
        contract_address: cfg.contractAddress,
        chain_id: chainId,
        network: chainId === 11155111 ? "Ethereum Sepolia Testnet" : `EVM Chain ${chainId}`,
        explorer_url: getExplorerTxUrl(receipt.hash, chainId)
      }));
      return;
    }

    throw new Error(`Unsupported bridge action: ${action}`);
  } catch (err) {
    const classified = classifyBlockchainError(err);
    console.log(JSON.stringify({
      success: false,
      blockchain_status: "Failed",
      configured: err.configured !== undefined ? Boolean(err.configured) : true,
      error_code: err.error_code || classified.error_code,
      signer_address: err.signer_address || null,
      error: err.error_code ? err.message : classified.error
    }));
  }
}

main().catch((err) => {
  const classified = classifyBlockchainError(err);
  console.log(JSON.stringify({
    success: false,
    blockchain_status: "Failed",
    error_code: classified.error_code,
    error: classified.error
  }));
  process.exit(0);
});
