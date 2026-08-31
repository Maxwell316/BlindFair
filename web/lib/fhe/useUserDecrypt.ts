"use client";

import { useCallback } from "react";
import { useAccount, useChainId, useSignTypedData } from "wagmi";
import { useFhevm } from "./FhevmProvider";

const DURATION_DAYS = 7;

type Auth = {
  keypair: { publicKey: string; privateKey: string };
  signature: string;
  startTimestamp: number;
  contracts: string[];
};

const memoryCache = new Map<string, Auth>();

function cacheKey(chainId: number, user: string, contracts: string[]) {
  return `blindfair.decrypt.${chainId}.${user.toLowerCase()}.${contracts
    .map((c) => c.toLowerCase())
    .sort()
    .join("-")}`;
}

function loadAuth(key: string): Auth | null {
  const inMemory = memoryCache.get(key);
  if (inMemory && isFresh(inMemory)) return inMemory;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Auth;
    if (!isFresh(parsed)) {
      localStorage.removeItem(key);
      return null;
    }
    memoryCache.set(key, parsed);
    return parsed;
  } catch {
    return null;
  }
}

function isFresh(auth: Auth): boolean {
  const expiry = auth.startTimestamp + DURATION_DAYS * 86_400 - 120;
  return Math.floor(Date.now() / 1000) < expiry;
}

function saveAuth(key: string, auth: Auth) {
  memoryCache.set(key, auth);
  try {
    localStorage.setItem(key, JSON.stringify(auth));
  } catch {
    /* private mode — memory cache still serves the session */
  }
}

export type DecryptResult = Record<string, bigint>;

/**
 * Returns a `decrypt(handles)` function that reveals one or more of the connected
 * wallet's ciphertext handles bound to `contractAddress`. The EIP-712 grant is signed
 * once per week and reused, so repeat reveals in a session don't re-prompt the wallet.
 */
export function useUserDecrypt(contractAddress: `0x${string}`) {
  const { ensure } = useFhevm();
  const { address } = useAccount();
  const chainId = useChainId();
  const { signTypedDataAsync } = useSignTypedData();

  const decrypt = useCallback(
    async (handles: string[]): Promise<DecryptResult> => {
      if (!address) throw new Error("Connect your wallet to decrypt");
      const instance = await ensure();
      const contracts = [contractAddress];
      const key = cacheKey(chainId, address, contracts);

      let auth = loadAuth(key);
      if (!auth) {
        const keypair = instance.generateKeypair();
        const startTimestamp = Math.floor(Date.now() / 1000);
        const eip712 = instance.createEIP712(
          keypair.publicKey,
          contracts,
          startTimestamp,
          DURATION_DAYS,
        );
        const signature = await signTypedDataAsync({
          domain: eip712.domain,
          types: {
            UserDecryptRequestVerification: eip712.types.UserDecryptRequestVerification,
          },
          primaryType: "UserDecryptRequestVerification",
          message: eip712.message,
        } as Parameters<typeof signTypedDataAsync>[0]);
        auth = { keypair, signature, startTimestamp, contracts };
        saveAuth(key, auth);
      }

      const pairs = handles.map((handle) => ({ handle, contractAddress }));
      const raw = await instance.userDecrypt(
        pairs,
        auth.keypair.privateKey,
        auth.keypair.publicKey,
        auth.signature.replace(/^0x/, ""),
        contracts,
        address,
        auth.startTimestamp,
        DURATION_DAYS,
      );

      const out: DecryptResult = {};
      for (const [handle, value] of Object.entries(raw)) {
        out[handle.toLowerCase()] = typeof value === "bigint" ? value : BigInt(Number(value));
      }
      return out;
    },
    [address, chainId, contractAddress, ensure, signTypedDataAsync],
  );

  return decrypt;
}
