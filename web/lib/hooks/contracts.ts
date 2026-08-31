import { CONTRACTS } from "../contracts";

export const poolContract = {
  address: CONTRACTS.blindFairPool.address,
  abi: CONTRACTS.blindFairPool.abi,
} as const;

export const tokenContract = {
  address: CONTRACTS.confidentialToken.address,
  abi: CONTRACTS.confidentialToken.abi,
} as const;
