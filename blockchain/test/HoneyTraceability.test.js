const { expect } = require("chai");
const { ethers } = require("hardhat");
const crypto = require("crypto");

describe("HoneyTraceability Smart Contract", function () {
  let contract;
  let admin;
  let authorizedBeekeeper;
  let unauthorizedUser;

  function computeSha256(obj) {
    const canonical = JSON.stringify(obj, Object.keys(obj).sort());
    return crypto.createHash("sha256").update(canonical).digest("hex");
  }

  beforeEach(async function () {
    [admin, authorizedBeekeeper, unauthorizedUser] = await ethers.getSigners();
    const HoneyTraceability = await ethers.getContractFactory("HoneyTraceability");
    contract = await HoneyTraceability.deploy();
    await contract.waitForDeployment();
  });

  it("registers a batch with SHA-256 hash, prevents duplicates, and emits BatchRegistered", async function () {
    const batchHash = computeSha256({
      batch_id: "HNY-2026-0100",
      beekeeper_id: "2",
      honey_variety: "wild acacia",
      harvest_quantity_kg: 120.0,
    });

    await expect(
      contract.registerBatch(
        "HNY-2026-0100",
        batchHash,
        authorizedBeekeeper.address,
        "Alexander Thorne",
        "API-2026-001",
        "Wild Acacia",
        1796000000,
        120
      )
    ).to.emit(contract, "BatchRegistered");

    const stored = await contract.getBatch("HNY-2026-0100");
    expect(stored.batchId).to.equal("HNY-2026-0100");
    expect(stored.recordHash).to.equal(batchHash);
    expect(stored.beekeeperWallet).to.equal(authorizedBeekeeper.address);
    expect(stored.currentStage).to.equal("Harvested");

    // Duplicate registration must revert
    await expect(
      contract.registerBatch(
        "HNY-2026-0100",
        batchHash,
        authorizedBeekeeper.address,
        "Alexander Thorne",
        "API-2026-001",
        "Wild Acacia",
        1796000000,
        120
      )
    ).to.be.revertedWith("HoneyChain: Batch ID already registered");
  });

  it("restricts unauthorized accounts and supports addBatchEvent lifecycle stages", async function () {
    const batchHash = computeSha256({ batch_id: "HNY-2026-0101" });

    // Unauthorized caller blocked
    await expect(
      contract
        .connect(unauthorizedUser)
        .registerBatch(
          "HNY-2026-0101",
          batchHash,
          unauthorizedUser.address,
          "Mallory",
          "API-X",
          "Clover",
          1796000000,
          50
        )
    ).to.be.revertedWith("HoneyChain: caller is not an authorized registrant");

    // Admin authorizes beekeeper wallet
    await contract.setAuthorizedRegistrant(authorizedBeekeeper.address, true);

    await contract
      .connect(authorizedBeekeeper)
      .registerBatch(
        "HNY-2026-0101",
        batchHash,
        authorizedBeekeeper.address,
        "Kiran Hegde",
        "API-SIRSI-01",
        "Wildflower",
        1796000000,
        55
      );

    for (const evType of ["Processed", "Quality Tested", "Packaged", "Dispatched"]) {
      await expect(
        contract
          .connect(authorizedBeekeeper)
          .addBatchEvent(
            "HNY-2026-0101",
            evType,
            `Stage updated to ${evType}`,
            "PureFlow Lab",
            "Sirsi, Karnataka",
            batchHash
          )
      ).to.emit(contract, "BatchEventAdded");
    }

    const events = await contract.getBatchEvents("HNY-2026-0101");
    expect(events.length).to.equal(5); // Harvested + 4 appended stages
    expect(events[4].eventType).to.equal("Dispatched");

    // Verify authentic vs tampered hash
    const [validMatch] = await contract.verifyBatch("HNY-2026-0101", batchHash);
    expect(validMatch).to.equal(true);

    const [tamperedMatch] = await contract.verifyBatch(
      "HNY-2026-0101",
      computeSha256({ batch_id: "HNY-2026-0101", tampered: true })
    );
    expect(tamperedMatch).to.equal(false);
  });
});
