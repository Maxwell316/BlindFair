import { task } from "hardhat/config";
import type { TaskArguments } from "hardhat/types";

const FAR_FUTURE = 4_102_444_800; // 2100-01-01

/**
 * Helpers for exercising a deployed BlindFair deployment from the CLI.
 *
 * Deployed addresses are read from hardhat-deploy artifacts, so run these after
 * `npx hardhat deploy --network <net>`.
 */

task("blindfair:addresses", "Print deployed BlindFair addresses").setAction(async (_args, hre) => {
  const token = await hre.deployments.get("ConfidentialToken");
  const pool = await hre.deployments.get("BlindFairPool");
  console.log("ConfidentialToken:", token.address);
  console.log("BlindFairPool:    ", pool.address);
});

task("blindfair:faucet", "Mint test tokens to an address")
  .addOptionalParam("to", "Recipient (defaults to first signer)")
  .addOptionalParam("amount", "Amount in whole tokens", "1000")
  .setAction(async (args: TaskArguments, hre) => {
    const [signer] = await hre.ethers.getSigners();
    const to = args.to ?? signer.address;
    const token = await hre.ethers.getContractAt("ConfidentialToken", (await hre.deployments.get("ConfidentialToken")).address);
    const units = BigInt(args.amount) * 10n ** 6n;
    const tx = await token.connect(signer).mint(to, units);
    await tx.wait();
    console.log(`Minted ${args.amount} tokens to ${to} (tx ${tx.hash})`);
  });

task("blindfair:approve-pool", "Approve the pool as an operator on the token").setAction(async (_args, hre) => {
  const [signer] = await hre.ethers.getSigners();
  const token = await hre.ethers.getContractAt("ConfidentialToken", (await hre.deployments.get("ConfidentialToken")).address);
  const pool = await hre.deployments.get("BlindFairPool");
  const tx = await token.connect(signer).setOperator(pool.address, FAR_FUTURE);
  await tx.wait();
  console.log(`${signer.address} approved pool ${pool.address} as operator (tx ${tx.hash})`);
});

task("blindfair:deposit", "Deposit an amount of tokens into the pool")
  .addParam("amount", "Amount in whole tokens")
  .setAction(async (args: TaskArguments, hre) => {
    await hre.fhevm.initializeCLIApi();
    const [signer] = await hre.ethers.getSigners();
    const poolAddr = (await hre.deployments.get("BlindFairPool")).address;
    const pool = await hre.ethers.getContractAt("BlindFairPool", poolAddr);

    const units = BigInt(args.amount) * 10n ** 6n;
    const enc = await hre.fhevm.createEncryptedInput(poolAddr, signer.address).add64(units).encrypt();
    const tx = await pool.connect(signer).deposit(enc.handles[0], enc.inputProof);
    await tx.wait();
    console.log(`Deposited ${args.amount} tokens (tx ${tx.hash})`);
  });

task("blindfair:fund", "Owner: fund the yield reserve")
  .addParam("amount", "Amount in whole tokens")
  .setAction(async (args: TaskArguments, hre) => {
    const [owner] = await hre.ethers.getSigners();
    const pool = await hre.ethers.getContractAt("BlindFairPool", (await hre.deployments.get("BlindFairPool")).address);
    const units = BigInt(args.amount) * 10n ** 6n;
    const tx = await pool.connect(owner).fundYieldReserve(units);
    await tx.wait();
    console.log(`Funded yield reserve with ${args.amount} tokens (tx ${tx.hash})`);
  });

task("blindfair:draw", "Trigger a draw (if due)").setAction(async (_args, hre) => {
  const [signer] = await hre.ethers.getSigners();
  const pool = await hre.ethers.getContractAt("BlindFairPool", (await hre.deployments.get("BlindFairPool")).address);
  const tx = await pool.connect(signer).triggerDraw();
  const receipt = await tx.wait();
  console.log(`Draw triggered (tx ${tx.hash}), round is now ${await pool.currentRound()}`);
  void receipt;
});

task("blindfair:verify", "Run verifyDrawFairness for a round")
  .addParam("round", "Round id")
  .setAction(async (args: TaskArguments, hre) => {
    const pool = await hre.ethers.getContractAt("BlindFairPool", (await hre.deployments.get("BlindFairPool")).address);
    const [isValid, details] = await pool.verifyDrawFairness(BigInt(args.round));
    console.log(`Round ${args.round}: ${isValid ? "VALID" : "INVALID"} — ${details}`);
    const record = await pool.getDrawRecord(BigInt(args.round));
    console.log(record);
  });

task("blindfair:status", "Print pool status").setAction(async (_args, hre) => {
  const pool = await hre.ethers.getContractAt("BlindFairPool", (await hre.deployments.get("BlindFairPool")).address);
  console.log("currentRound:      ", (await pool.currentRound()).toString());
  console.log("depositorCount:    ", (await pool.depositorCount()).toString());
  console.log("yieldReserve:      ", (await pool.yieldReserve()).toString());
  console.log("drawInterval:      ", (await pool.drawInterval()).toString());
  console.log("nextDrawTimestamp: ", (await pool.nextDrawTimestamp()).toString());
  console.log("isDrawDue:         ", await pool.isDrawDue());
  console.log("paused:            ", await pool.paused());
});
