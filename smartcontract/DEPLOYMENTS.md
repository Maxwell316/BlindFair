# Deployments

## Ethereum Sepolia (chainId 11155111)

Deployed 2026-08-31. Zama fhEVM coprocessor config: `ZamaEthereumConfig` (`@fhevm/solidity ^0.11`).

| Contract | Address | Explorer |
|---|---|---|
| `ConfidentialToken` (bfUSD, 6 decimals) | `0x15Bf3F5d47dF500C20dEd503586125C3eF58B531` | [verified ✔](https://sepolia.etherscan.io/address/0x15Bf3F5d47dF500C20dEd503586125C3eF58B531#code) |
| `BlindFairPool` | `0x08d458D1Ed0D6F3f139225D3dec94C651F9ae025` | [verified ✔](https://sepolia.etherscan.io/address/0x08d458D1Ed0D6F3f139225D3dec94C651F9ae025#code) |

Constructor args:
- `ConfidentialToken("BlindFair USD", "bfUSD")`
- `BlindFairPool(0x15Bf3F5d47dF500C20dEd503586125C3eF58B531, 3600, true)` — 1h interval, permissionless draws

Deployer / owner: `0x89a68d0731F9Bc419d606f1F31Ead04c3fBDFdd6`

### Post-deploy state (smoke-tested on-chain)

- deployer approved as pool operator on the token
- faucet-minted 100,000 bfUSD to the deployer
- deposited 1,000 bfUSD (encrypted) into the pool
- **round 1 drawn** (500 bfUSD prize) — `verifyDrawFairness(1)` returns `VALID`
- yield reserve re-funded with 500 bfUSD for the next round

### Redeploy / re-verify

```bash
npx hardhat deploy --network sepolia
npx hardhat verify --network sepolia <token> "BlindFair USD" "bfUSD"
npx hardhat verify --network sepolia <pool> <token> 3600 true
```

`.env` keys used: `PRIVATE_KEY`, `UNICHAIN_SEPOLIA_RPC_URL` (an Ethereum-Sepolia RPC despite the
name — also accepts `SEPOLIA_RPC_URL`), `ETHERSCAN_API_KEY` (Etherscan API **v2**, one key).
