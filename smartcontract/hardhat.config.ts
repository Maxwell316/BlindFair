import * as dotenv from "dotenv";
dotenv.config();

import "@fhevm/hardhat-plugin";
import "@nomicfoundation/hardhat-chai-matchers";
import "@nomicfoundation/hardhat-ethers";
import "@nomicfoundation/hardhat-verify";
import "@typechain/hardhat";
import "hardhat-deploy";
import "hardhat-gas-reporter";
import type { HardhatUserConfig } from "hardhat/config";
import { vars } from "hardhat/config";
import "solidity-coverage";

import "./tasks/accounts";
import "./tasks/BlindFair";

// Secrets are read from `.env` (see `.env.example`), falling back to `npx hardhat vars`.
const env = (key: string, fallback = ""): string => process.env[key] ?? vars.get(key, fallback);

const MNEMONIC: string = env("MNEMONIC", "test test test test test test test test test test test junk");
const PRIVATE_KEY: string = env("PRIVATE_KEY");
// Zama fhEVM runs on Ethereum Sepolia (chainId 11155111). Any Sepolia RPC URL works.
const SEPOLIA_RPC_URL: string =
  env("SEPOLIA_RPC_URL") || env("UNICHAIN_SEPOLIA_RPC_URL") || "https://ethereum-sepolia-rpc.publicnode.com";
const ETHERSCAN_API_KEY: string = env("ETHERSCAN_API_KEY");

const sepoliaAccounts = PRIVATE_KEY
  ? [PRIVATE_KEY.startsWith("0x") ? PRIVATE_KEY : `0x${PRIVATE_KEY}`]
  : { mnemonic: MNEMONIC, path: "m/44'/60'/0'/0/", count: 10 };

const config: HardhatUserConfig = {
  defaultNetwork: "hardhat",
  namedAccounts: {
    deployer: 0,
  },
  // Etherscan API v2: a single key across all chains.
  etherscan: {
    apiKey: ETHERSCAN_API_KEY,
  },
  gasReporter: {
    currency: "USD",
    enabled: process.env.REPORT_GAS ? true : false,
  },
  networks: {
    hardhat: {
      accounts: {
        mnemonic: MNEMONIC,
        count: 10,
      },
      chainId: 31337,
    },
    localhost: {
      url: "http://127.0.0.1:8545",
      chainId: 31337,
    },
    sepolia: {
      accounts: sepoliaAccounts,
      chainId: 11155111,
      url: SEPOLIA_RPC_URL,
    },
  },
  paths: {
    artifacts: "./artifacts",
    cache: "./cache",
    sources: "./contracts",
    tests: "./test",
  },
  solidity: {
    version: "0.8.27",
    settings: {
      metadata: {
        bytecodeHash: "none",
      },
      optimizer: {
        enabled: true,
        runs: 800,
      },
      evmVersion: "cancun",
    },
  },
  typechain: {
    outDir: "types",
    target: "ethers-v6",
  },
};

export default config;
