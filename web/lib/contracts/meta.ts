// Hand-maintained companion to the auto-generated ./index.ts.
// Extra chain/contract facts the export script does not emit.

export const TOKEN = {
  symbol: "bfUSD",
  name: "BlindFair USD",
  decimals: 6,
} as const;

/** `RAND_PRECISION` in BlindFairPool — the weighted draw resolution (a power of two). */
export const RAND_PRECISION = 65536n;

/** Deployer / owner of the Sepolia deployment (admin-only controls check against this). */
export const POOL_OWNER = "0x89a68d0731F9Bc419d606f1F31Ead04c3fBDFdd6" as const;

/** First block that contains pool/token events — lower bound for log queries. */
export const DEPLOY_BLOCK = 11604900n;

export const EXPLORER_URL = "https://sepolia.etherscan.io";

export const txUrl = (hash: string) => `${EXPLORER_URL}/tx/${hash}`;
export const addressUrl = (addr: string) => `${EXPLORER_URL}/address/${addr}`;

/** A zero bytes32 handle means the ciphertext slot was never initialised. */
export const UNINITIALIZED_HANDLE =
  "0x0000000000000000000000000000000000000000000000000000000000000000" as const;

export const isInitializedHandle = (h?: string | null): h is `0x${string}` =>
  !!h && h !== UNINITIALIZED_HANDLE;
