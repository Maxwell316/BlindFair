import { execFileSync } from "node:child_process";
import { join } from "node:path";

import type { HardhatRuntimeEnvironment } from "hardhat/types";
import type { DeployFunction } from "hardhat-deploy/types";

/**
 * Deploys the BlindFair stack:
 *   1. ConfidentialToken   — the confidential ERC-7984-style test deposit / prize asset
 *   2. BlindFairPool       — the confidential no-loss prize pool
 *
 * and wires them for a demo:
 *   - the deployer approves the pool as a token operator (so `fundYieldReserve` works)
 *   - optionally mints the deployer a bag of test tokens and seeds the yield reserve
 *
 * Env knobs (all optional):
 *   BLINDFAIR_DRAW_INTERVAL   seconds between draws               (default 3600)
 *   BLINDFAIR_PERMISSIONLESS   "true" => anyone can trigger a due draw (default true)
 *   BLINDFAIR_SEED_TOKENS     whole tokens to mint the deployer   (default 1000000 on local, 0 otherwise)
 *   BLINDFAIR_SEED_YIELD      whole tokens to pre-fund the prize   (default 0)
 */
const func: DeployFunction = async function (hre: HardhatRuntimeEnvironment) {
  const { deployments, getNamedAccounts, network, fhevm } = hre;
  const { deploy, log, execute } = deployments;
  const { deployer } = await getNamedAccounts();

  const isLocal = network.name === "hardhat" || network.name === "localhost";

  // The FHEVM CLI (needed for the post-deploy FHE calls: mint / fundYieldReserve) only
  // supports `--network localhost` and `--network sepolia`. On the in-process `hardhat`
  // network we deploy + wire the operator only; seed via the `blindfair:*` tasks instead.
  const canSeed = network.name === "localhost" || network.name === "sepolia";
  if (canSeed) {
    await fhevm.initializeCLIApi();
  }

  const drawInterval = Number(process.env.BLINDFAIR_DRAW_INTERVAL ?? 3600);
  const permissionless = (process.env.BLINDFAIR_PERMISSIONLESS ?? "true") === "true";
  const seedTokens = BigInt(process.env.BLINDFAIR_SEED_TOKENS ?? (isLocal ? "1000000" : "0"));
  const seedYield = BigInt(process.env.BLINDFAIR_SEED_YIELD ?? "0");

  const token = await deploy("ConfidentialToken", {
    from: deployer,
    args: ["BlindFair USD", "bfUSD"],
    log: true,
  });

  const pool = await deploy("BlindFairPool", {
    from: deployer,
    args: [token.address, drawInterval, permissionless],
    log: true,
  });

  log(`ConfidentialToken: ${token.address}`);
  log(`BlindFairPool:     ${pool.address}  (interval ${drawInterval}s, permissionless=${permissionless})`);

  // The deployer must be an operator of the pool to fund the yield reserve.
  const FAR_FUTURE = 4_102_444_800;
  await execute("ConfidentialToken", { from: deployer, log: true }, "setOperator", pool.address, FAR_FUTURE);

  // Sync ABIs + addresses into the web app.
  try {
    execFileSync("node", [join(__dirname, "..", "scripts", "export-to-web.mjs")], { stdio: "inherit" });
  } catch (err) {
    log(`(could not export ABIs to web/: ${(err as Error).message})`);
  }

  if (!canSeed && (seedTokens > 0n || seedYield > 0n)) {
    log("Skipping token/yield seeding on the in-process 'hardhat' network — use `npx hardhat blindfair:faucet` / `blindfair:fund` against `--network localhost`.");
    return;
  }

  if (seedTokens > 0n) {
    await execute("ConfidentialToken", { from: deployer, log: true }, "mint", deployer, seedTokens * 10n ** 6n);
    log(`Minted ${seedTokens} bfUSD to deployer`);
  }

  if (seedYield > 0n) {
    await execute("BlindFairPool", { from: deployer, log: true }, "fundYieldReserve", seedYield * 10n ** 6n);
    log(`Seeded yield reserve with ${seedYield} bfUSD`);
  }
};

func.tags = ["BlindFair"];
export default func;
