# BlindFair contracts — Hardhat 2 + FHEVM (Zama Protocol)

## Project layout

```
contracts/          Solidity sources
  ConfidentialToken.sol      ERC-7984-style confidential deposit/prize token
  BlindFairPool.sol          the confidential no-loss prize pool + Proof Panel
  interfaces/IConfidentialToken.sol
deploy/             hardhat-deploy scripts (01_deploy_blindfair.ts)
tasks/              CLI tasks (accounts.ts, BlindFair.ts — blindfair:* helpers)
test/              Mocha + ethers + FHEVM-mock tests (BlindFairPool.ts)
hardhat.config.ts   Solidity 0.8.27, cancun, @fhevm/hardhat-plugin
```

## Working in this project

- FHEVM stack: `@fhevm/solidity` `^0.11`, `@fhevm/hardhat-plugin` `^0.4`. Contracts inherit
  `ZamaEthereumConfig` from `@fhevm/solidity/config/ZamaConfig.sol`.
- `FHE.div` / `FHE.rem` accept **plaintext divisors only** — the weighted draw and odds logic are
  written around that constraint (multiply-and-compare, never divide by ciphertext).
- The async decryption-oracle callback API is **not** in `@fhevm/solidity` `0.11`; use
  `FHE.makePubliclyDecryptable` + off-chain `publicDecrypt` + `FHE.checkSignatures`, or move an
  encrypted handle directly (as `claim()` does).
- Tests run against the FHEVM **mock** (`fhevm.isMock`); `initializeCLIApi()` only works on
  `--network localhost` / `--network sepolia`.
- `npm run compile` then `npx tsc --noEmit`, then `npm test`.

## Docs

- Zama Protocol — https://docs.zama.org/protocol
- Hardhat 2 — https://v2.hardhat.org
- ethers v6 — https://docs.ethers.org/v6/
