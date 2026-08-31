import { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";
import { time } from "@nomicfoundation/hardhat-network-helpers";
import { FhevmType } from "@fhevm/hardhat-plugin";
import { anyUint } from "@nomicfoundation/hardhat-chai-matchers/withArgs";
import { expect } from "chai";
import { ethers, fhevm } from "hardhat";

import { BlindFairPool, ConfidentialToken } from "../types";

const DEC = 10n ** 6n;
const FAR_FUTURE = 4_102_444_800;
const DRAW_INTERVAL = 3600;

type Signers = {
  owner: HardhatEthersSigner;
  alice: HardhatEthersSigner;
  bob: HardhatEthersSigner;
  carol: HardhatEthersSigner;
  outsider: HardhatEthersSigner;
};

describe("BlindFairPool", function () {
  let signers: Signers;
  let token: ConfidentialToken;
  let pool: BlindFairPool;
  let tokenAddr: string;
  let poolAddr: string;

  before(async function () {
    const s = await ethers.getSigners();
    signers = { owner: s[0], alice: s[1], bob: s[2], carol: s[3], outsider: s[4] };
  });

  beforeEach(async function () {
    if (!fhevm.isMock) {
      console.warn("This suite only runs against the FHEVM mock environment");
      this.skip();
    }

    const TokenFactory = await ethers.getContractFactory("ConfidentialToken");
    token = (await TokenFactory.deploy("BlindFair USD", "bfUSD")) as ConfidentialToken;
    tokenAddr = await token.getAddress();

    const PoolFactory = await ethers.getContractFactory("BlindFairPool");
    pool = (await PoolFactory.deploy(tokenAddr, DRAW_INTERVAL, true)) as BlindFairPool;
    poolAddr = await pool.getAddress();
  });

  // ---------------------------------------------------------------
  // helpers
  // ---------------------------------------------------------------

  async function fund(who: HardhatEthersSigner, whole: bigint) {
    await (await token.mint(who.address, whole * DEC)).wait();
    await (await token.connect(who).setOperator(poolAddr, FAR_FUTURE)).wait();
  }

  async function deposit(who: HardhatEthersSigner, whole: bigint) {
    const enc = await fhevm.createEncryptedInput(poolAddr, who.address).add64(whole * DEC).encrypt();
    await (await pool.connect(who).deposit(enc.handles[0], enc.inputProof)).wait();
  }

  async function withdraw(who: HardhatEthersSigner, whole: bigint) {
    const enc = await fhevm.createEncryptedInput(poolAddr, who.address).add64(whole * DEC).encrypt();
    await (await pool.connect(who).withdraw(enc.handles[0], enc.inputProof)).wait();
  }

  async function myBalance(who: HardhatEthersSigner): Promise<bigint> {
    const handle = await pool.connect(who).getMyEncryptedBalance();
    return fhevm.userDecryptEuint(FhevmType.euint64, handle, poolAddr, who);
  }

  async function myWinnings(who: HardhatEthersSigner): Promise<bigint> {
    const handle = await pool.connect(who).getMyPendingWinnings();
    if (handle === ethers.ZeroHash) return 0n;
    return fhevm.userDecryptEuint(FhevmType.euint64, handle, poolAddr, who);
  }

  async function tokenBalance(who: HardhatEthersSigner): Promise<bigint> {
    const handle = await token.confidentialBalanceOf(who.address);
    if (handle === ethers.ZeroHash) return 0n;
    return fhevm.userDecryptEuint(FhevmType.euint64, handle, tokenAddr, who);
  }

  async function fundYield(whole: bigint) {
    await fund(signers.owner, whole);
    await (await pool.connect(signers.owner).fundYieldReserve(whole * DEC)).wait();
  }

  // ---------------------------------------------------------------
  // deposit
  // ---------------------------------------------------------------

  describe("deposit", function () {
    it("credits an encrypted balance and registers the depositor", async function () {
      await fund(signers.alice, 1000n);
      await deposit(signers.alice, 100n);

      expect(await myBalance(signers.alice)).to.eq(100n * DEC);
      expect(await pool.depositorCount()).to.eq(1);
      expect(await pool.isDepositor(signers.alice.address)).to.eq(true);
      expect(await tokenBalance(signers.alice)).to.eq(900n * DEC);
    });

    it("accumulates across multiple deposits without double-registering", async function () {
      await fund(signers.alice, 1000n);
      await deposit(signers.alice, 100n);
      await deposit(signers.alice, 50n);

      expect(await myBalance(signers.alice)).to.eq(150n * DEC);
      expect(await pool.depositorCount()).to.eq(1);
    });

    it("emits Deposited without an amount", async function () {
      await fund(signers.alice, 1000n);
      const enc = await fhevm.createEncryptedInput(poolAddr, signers.alice.address).add64(100n * DEC).encrypt();
      await expect(pool.connect(signers.alice).deposit(enc.handles[0], enc.inputProof))
        .to.emit(pool, "Deposited")
        .withArgs(signers.alice.address, anyUint);
    });

    it("reverts when paused", async function () {
      await fund(signers.alice, 1000n);
      await (await pool.connect(signers.owner).pause()).wait();
      const enc = await fhevm.createEncryptedInput(poolAddr, signers.alice.address).add64(1n * DEC).encrypt();
      await expect(pool.connect(signers.alice).deposit(enc.handles[0], enc.inputProof)).to.be.revertedWithCustomError(
        pool,
        "IsPaused",
      );
    });
  });

  // ---------------------------------------------------------------
  // withdraw + no-loss invariant
  // ---------------------------------------------------------------

  describe("withdraw", function () {
    it("partial withdraw returns principal and reduces the encrypted balance", async function () {
      await fund(signers.alice, 1000n);
      await deposit(signers.alice, 100n);
      await withdraw(signers.alice, 40n);

      expect(await myBalance(signers.alice)).to.eq(60n * DEC);
      expect(await tokenBalance(signers.alice)).to.eq(940n * DEC);
    });

    it("over-withdraw is clamped to zero (no revert, no decryption)", async function () {
      await fund(signers.alice, 1000n);
      await deposit(signers.alice, 100n);
      await withdraw(signers.alice, 999n);

      expect(await myBalance(signers.alice)).to.eq(100n * DEC);
      expect(await tokenBalance(signers.alice)).to.eq(900n * DEC);
    });

    it("withdrawAll returns the full principal", async function () {
      await fund(signers.alice, 1000n);
      await deposit(signers.alice, 250n);
      await (await pool.connect(signers.alice).withdrawAll()).wait();

      expect(await myBalance(signers.alice)).to.eq(0n);
      expect(await tokenBalance(signers.alice)).to.eq(1000n * DEC);
    });

    it("withdrawAll works while paused (no-loss is never pausable)", async function () {
      await fund(signers.alice, 1000n);
      await deposit(signers.alice, 250n);
      await (await pool.connect(signers.owner).pause()).wait();

      await (await pool.connect(signers.alice).withdrawAll()).wait();
      expect(await tokenBalance(signers.alice)).to.eq(1000n * DEC);
    });

    it("NO-LOSS INVARIANT: principal is fully recoverable regardless of draws", async function () {
      await fund(signers.alice, 1000n);
      await fund(signers.bob, 1000n);
      await deposit(signers.alice, 300n);
      await deposit(signers.bob, 700n);

      for (let i = 0; i < 3; i++) {
        await fundYield(10n);
        await time.increase(DRAW_INTERVAL + 1);
        await (await pool.connect(signers.outsider).triggerDraw()).wait();
      }

      await (await pool.connect(signers.alice).withdrawAll()).wait();
      await (await pool.connect(signers.bob).withdrawAll()).wait();

      // Everyone gets exactly their principal back from the pool balance.
      expect(await tokenBalance(signers.alice)).to.eq(1000n * DEC);
      expect(await tokenBalance(signers.bob)).to.eq(1000n * DEC);
    });
  });

  // ---------------------------------------------------------------
  // draw mechanics
  // ---------------------------------------------------------------

  describe("triggerDraw", function () {
    beforeEach(async function () {
      await fund(signers.alice, 1000n);
      await deposit(signers.alice, 100n);
    });

    it("reverts before the interval elapses", async function () {
      await fundYield(10n);
      await expect(pool.connect(signers.outsider).triggerDraw()).to.be.revertedWithCustomError(pool, "NoDrawDue");
    });

    it("reverts with no yield", async function () {
      await time.increase(DRAW_INTERVAL + 1);
      await expect(pool.connect(signers.outsider).triggerDraw()).to.be.revertedWithCustomError(pool, "NoYield");
    });

    it("reverts with no depositors", async function () {
      const PoolFactory = await ethers.getContractFactory("BlindFairPool");
      const emptyPool = (await PoolFactory.deploy(tokenAddr, DRAW_INTERVAL, true)) as BlindFairPool;
      await time.increase(DRAW_INTERVAL + 1);
      await expect(emptyPool.connect(signers.outsider).triggerDraw()).to.be.revertedWithCustomError(
        emptyPool,
        "NoDepositors",
      );
    });

    it("advances the round, resets the reserve, and credits the winner", async function () {
      await fundYield(10n);
      await time.increase(DRAW_INTERVAL + 1);
      await expect(pool.connect(signers.outsider).triggerDraw())
        .to.emit(pool, "DrawTriggered")
        .withArgs(1, anyUint, 10n * DEC);

      expect(await pool.currentRound()).to.eq(1);
      expect(await pool.yieldReserve()).to.eq(0);
      // Alice is the only depositor, so she must have won.
      expect(await myWinnings(signers.alice)).to.eq(10n * DEC);
    });

    it("honours owner-only mode when not permissionless", async function () {
      const PoolFactory = await ethers.getContractFactory("BlindFairPool");
      const gatedPool = (await PoolFactory.deploy(tokenAddr, DRAW_INTERVAL, false)) as BlindFairPool;
      const gatedAddr = await gatedPool.getAddress();

      await (await token.mint(signers.alice.address, 100n * DEC)).wait();
      await (await token.connect(signers.alice).setOperator(gatedAddr, FAR_FUTURE)).wait();
      const enc = await fhevm.createEncryptedInput(gatedAddr, signers.alice.address).add64(100n * DEC).encrypt();
      await (await gatedPool.connect(signers.alice).deposit(enc.handles[0], enc.inputProof)).wait();

      await (await token.mint(signers.owner.address, 10n * DEC)).wait();
      await (await token.connect(signers.owner).setOperator(gatedAddr, FAR_FUTURE)).wait();
      await (await gatedPool.connect(signers.owner).fundYieldReserve(10n * DEC)).wait();

      await time.increase(DRAW_INTERVAL + 1);
      await expect(gatedPool.connect(signers.outsider).triggerDraw()).to.be.revertedWithCustomError(
        gatedPool,
        "DrawNotPermissionless",
      );
      await expect(gatedPool.connect(signers.owner).triggerDraw()).to.emit(gatedPool, "DrawTriggered");
    });
  });

  // ---------------------------------------------------------------
  // weighted selection distribution
  // ---------------------------------------------------------------

  describe("deposit-weighted selection", function () {
    it("STATISTICAL: a 3x-heavier depositor wins meaningfully more often", async function () {
      this.timeout(180_000);

      await fund(signers.alice, 100_000n);
      await fund(signers.bob, 100_000n);
      await deposit(signers.alice, 25n); // 25%
      await deposit(signers.bob, 75n); // 75%

      const ROUNDS = 16;
      for (let i = 0; i < ROUNDS; i++) {
        await fundYield(1n);
        await time.increase(DRAW_INTERVAL + 1);
        await (await pool.connect(signers.outsider).triggerDraw()).wait();
      }

      const aliceWins = (await myWinnings(signers.alice)) / DEC;
      const bobWins = (await myWinnings(signers.bob)) / DEC;

      expect(aliceWins + bobWins).to.eq(BigInt(ROUNDS));
      // Bob (75%) should clearly out-win Alice (25%) over 16 rounds.
      expect(bobWins).to.be.greaterThan(aliceWins);
      expect(bobWins).to.be.greaterThanOrEqual(9n);
    });
  });

  // ---------------------------------------------------------------
  // claim
  // ---------------------------------------------------------------

  describe("claim", function () {
    it("pays the encrypted prize to the winner and is idempotent", async function () {
      await fund(signers.alice, 1000n);
      await deposit(signers.alice, 100n);
      await fundYield(10n);
      await time.increase(DRAW_INTERVAL + 1);
      await (await pool.connect(signers.outsider).triggerDraw()).wait();

      const before = await tokenBalance(signers.alice);
      await expect(pool.connect(signers.alice).claim()).to.emit(pool, "Claimed");
      expect(await tokenBalance(signers.alice)).to.eq(before + 10n * DEC);
      expect(await myWinnings(signers.alice)).to.eq(0n);

      // second claim is a no-op transfer of zero
      await (await pool.connect(signers.alice).claim()).wait();
      expect(await tokenBalance(signers.alice)).to.eq(before + 10n * DEC);
    });

    it("reverts for a depositor who never won", async function () {
      await fund(signers.alice, 1000n);
      await fund(signers.bob, 1000n);
      await deposit(signers.alice, 100n);
      await deposit(signers.bob, 100n);

      await expect(pool.connect(signers.carol).claim()).to.be.revertedWithCustomError(pool, "NotDepositor");
    });
  });

  // ---------------------------------------------------------------
  // encrypted odds
  // ---------------------------------------------------------------

  describe("getMyEncryptedOdds", function () {
    it("returns a higher bucket for a larger share, without revealing the total", async function () {
      await fund(signers.alice, 100_000n);
      await fund(signers.bob, 100_000n);
      await deposit(signers.alice, 10n); // 10%
      await deposit(signers.bob, 90n); // 90%

      await (await pool.connect(signers.alice).getMyEncryptedOdds()).wait();
      await (await pool.connect(signers.bob).getMyEncryptedOdds()).wait();

      const aliceBucket = await fhevm.userDecryptEuint(
        FhevmType.euint64,
        await pool.connect(signers.alice).getMyOddsHandle(),
        poolAddr,
        signers.alice,
      );
      const bobBucket = await fhevm.userDecryptEuint(
        FhevmType.euint64,
        await pool.connect(signers.bob).getMyOddsHandle(),
        poolAddr,
        signers.bob,
      );

      // buckets are floor(share * 20): ~2 for Alice, ~18 for Bob
      expect(bobBucket).to.be.greaterThan(aliceBucket);
      expect(aliceBucket).to.be.lessThanOrEqual(3n);
      expect(bobBucket).to.be.greaterThanOrEqual(17n);
    });
  });

  // ---------------------------------------------------------------
  // Proof Panel
  // ---------------------------------------------------------------

  describe("Proof Panel", function () {
    async function runOneDraw() {
      await fund(signers.alice, 1000n);
      await fund(signers.bob, 1000n);
      await deposit(signers.alice, 40n);
      await deposit(signers.bob, 60n);
      await fundYield(10n);
      await time.increase(DRAW_INTERVAL + 1);
      await (await pool.connect(signers.outsider).triggerDraw()).wait();
    }

    it("verifyDrawFairness passes for an untampered draw and is wallet-free", async function () {
      await runOneDraw();

      // callable with a plain provider call, no signer
      const [isValid, details] = await pool.connect(signers.outsider).verifyDrawFairness(1);
      expect(isValid).to.eq(true);
      expect(details).to.contain("0 balances exposed");

      const record = await pool.getDrawRecord(1);
      expect(record.roundId).to.eq(1);
      expect(record.prizeAmount).to.eq(10n * DEC);
      expect(record.depositorCount).to.eq(2);
      expect(record.randomnessHandle).to.not.eq(ethers.ZeroHash);
      expect(record.winnerHandle).to.not.eq(ethers.ZeroHash);
      expect(record.totalPoolCommitment).to.not.eq(ethers.ZeroHash);
      expect(record.selectionProofHash).to.not.eq(ethers.ZeroHash);
    });

    it("the random selection point is publicly decryptable and in range", async function () {
      await runOneDraw();
      const handle = await pool.getRoundRandomnessHandle(1);
      const p = await fhevm.publicDecryptEuint(FhevmType.euint64, handle);
      expect(p).to.be.greaterThanOrEqual(0n);
      expect(p).to.be.lessThan(65536n);
    });

    it("markDrawVerified persists the flag and emits", async function () {
      await runOneDraw();
      await expect(pool.connect(signers.outsider).markDrawVerified(1)).to.emit(pool, "DrawVerified").withArgs(1, true);
      const record = await pool.getDrawRecord(1);
      expect(record.verified).to.eq(true);
    });

    it("verifyDrawFairness rejects an unknown round", async function () {
      await runOneDraw();
      const [isValid, details] = await pool.verifyDrawFairness(999);
      expect(isValid).to.eq(false);
      expect(details).to.eq("unknown round");
    });

    it("NEGATIVE: a tampered draw record fails verification", async function () {
      await runOneDraw();

      // drawHistory is state var #17 -> slot 12; struct field `timestamp` is offset +1.
      const DRAW_HISTORY_SLOT = 12n;
      const base = BigInt(
        ethers.keccak256(ethers.AbiCoder.defaultAbiCoder().encode(["uint256", "uint256"], [1, DRAW_HISTORY_SLOT])),
      );
      const timestampSlot = ethers.toBeHex(base + 1n, 32);
      await ethers.provider.send("hardhat_setStorageAt", [
        poolAddr,
        timestampSlot,
        ethers.toBeHex(99999999n, 32),
      ]);

      const [isValid, details] = await pool.verifyDrawFairness(1);
      expect(isValid).to.eq(false);
      expect(details).to.contain("tampered");
    });
  });

  // ---------------------------------------------------------------
  // admin
  // ---------------------------------------------------------------

  describe("admin", function () {
    it("only owner can pause / set interval / fund", async function () {
      await expect(pool.connect(signers.alice).pause()).to.be.revertedWithCustomError(pool, "NotOwner");
      await expect(pool.connect(signers.alice).setDrawInterval(10)).to.be.revertedWithCustomError(pool, "NotOwner");
      await expect(pool.connect(signers.alice).fundYieldReserve(1)).to.be.revertedWithCustomError(pool, "NotOwner");
    });

    it("setDrawInterval takes effect", async function () {
      await (await pool.connect(signers.owner).setDrawInterval(10)).wait();
      expect(await pool.drawInterval()).to.eq(10);
    });

    it("transferOwnership moves control", async function () {
      await (await pool.connect(signers.owner).transferOwnership(signers.alice.address)).wait();
      expect(await pool.owner()).to.eq(signers.alice.address);
      await expect(pool.connect(signers.alice).pause()).to.emit(pool, "PausedSet").withArgs(true);
    });
  });
});
