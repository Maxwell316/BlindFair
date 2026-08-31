import { RPC_URL } from "../chain";

// The relayer SDK ships a UMD bundle that expects its wasm next to the site root
// (`/tfhe_bg.wasm`, `/kms_lib_bg.wasm` — both copied into /public). Loading it via a
// script tag keeps the multi-megabyte wasm entirely out of the app bundle and away
// from the Turbopack pipeline.

type RelayerSDK = {
  initSDK: (opts?: { thread?: number }) => Promise<boolean>;
  createInstance: (config: Record<string, unknown>) => Promise<FhevmInstance>;
  SepoliaConfig: Record<string, unknown>;
};

export type FhevmInstance = {
  createEncryptedInput: (
    contractAddress: string,
    userAddress: string,
  ) => {
    add64: (value: bigint | number) => unknown;
    encrypt: () => Promise<{ handles: Uint8Array[]; inputProof: Uint8Array }>;
  };
  generateKeypair: () => { publicKey: string; privateKey: string };
  createEIP712: (
    publicKey: string,
    contractAddresses: string[],
    startTimestamp: number,
    durationDays: number,
  ) => {
    domain: Record<string, unknown>;
    types: Record<string, { name: string; type: string }[]>;
    message: Record<string, unknown>;
  };
  userDecrypt: (
    handles: { handle: string; contractAddress: string }[],
    privateKey: string,
    publicKey: string,
    signature: string,
    contractAddresses: string[],
    userAddress: string,
    startTimestamp: number,
    durationDays: number,
  ) => Promise<Record<`0x${string}`, bigint | boolean | string>>;
  publicDecrypt: (
    handles: string[],
  ) => Promise<{ clearValues: Record<`0x${string}`, bigint | boolean | string> }>;
};

declare global {
  interface Window {
    relayerSDK?: RelayerSDK;
  }
}

const SDK_SRC = "/relayer-sdk.umd.cjs";

let scriptPromise: Promise<RelayerSDK> | null = null;
let instancePromise: Promise<FhevmInstance> | null = null;

function loadScript(): Promise<RelayerSDK> {
  if (scriptPromise) return scriptPromise;
  scriptPromise = new Promise<RelayerSDK>((resolve, reject) => {
    if (typeof window === "undefined") {
      reject(new Error("Relayer SDK can only load in the browser"));
      return;
    }
    if (window.relayerSDK) {
      resolve(window.relayerSDK);
      return;
    }
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${SDK_SRC}"]`);
    const el = existing ?? document.createElement("script");
    el.src = SDK_SRC;
    el.async = true;
    el.addEventListener("load", () => {
      if (window.relayerSDK) resolve(window.relayerSDK);
      else reject(new Error("Relayer SDK loaded but did not register"));
    });
    el.addEventListener("error", () => reject(new Error("Failed to load the encryption engine")));
    if (!existing) document.head.appendChild(el);
  });
  return scriptPromise;
}

/** Lazily build the one shared FHEVM instance. Safe to call from anywhere, any number of times. */
export function getFhevm(): Promise<FhevmInstance> {
  if (instancePromise) return instancePromise;
  instancePromise = (async () => {
    const sdk = await loadScript();
    await sdk.initSDK();
    return sdk.createInstance({ ...sdk.SepoliaConfig, network: RPC_URL });
  })().catch((err) => {
    instancePromise = null; // let the next caller retry
    throw err;
  });
  return instancePromise;
}
