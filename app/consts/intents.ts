import {
  arbitrum,
  avalanche,
  base,
  bsc,
  gnosis,
  mainnet,
  optimism,
  polygon,
} from "wagmi/chains";

/**
 * 1Click (NEAR Intents) sponsored deposits against the shared Mavryk Bridge
 * ETH backend (`near-intents/backend.md`, API v0.0.9, prefix `/v1`).
 *
 * The user pays with any source asset the backend lists in `GET
 * /v1/metadata` (twelve networks: eight EVM chains, Solana, NEAR, Aptos and
 * Bitcoin). 1Click swaps it into the default settlement token (USDT0 on
 * Arbitrum One at launch), the backend forwards it into the EVM WrapBridge
 * and the bridge mints the wrapped token (wUSDT) on Mavryk.
 *
 * It is the Deposit Funds "Send From Any Network" flow and is always on;
 * `INTENTS_API` must be set at build time. `INTENTS_API_MODE=mock` swaps the
 * HTTP client for the in-browser simulator in
 * `~/lib/apis/intents/intents.mock.ts`; production defaults to `http`.
 */
// Vite `define`s `process.env`, as for ETHEREUM_RPC_URL in ethereum.config.ts.
const env = (name: string): string | undefined =>
  process.env[name]?.trim() || undefined;

const originOf = (value: string | undefined) => {
  try {
    return value ? new URL(value).origin : undefined;
  } catch {
    return undefined;
  }
};

export const INTENTS_API_MODE: "mock" | "http" =
  env("INTENTS_API_MODE") === "mock" ? "mock" : "http";
/**
 * Backend origin (e.g. `https://basenet.bridge-api.mavryk.network`), or a
 * same-origin path such as `/intents-api` that the Vite dev server proxies to
 * `INTENTS_API_PROXY_TARGET` (the Gateway CORS allowlist has no localhost).
 */
export const INTENTS_API_URL = env("INTENTS_API") ?? "";
export const INTENTS_API_PROXY_TARGET = env("INTENTS_API_PROXY_TARGET");

/**
 * Backend environment identity. Persisted operations (with their
 * capabilities) and React Query caches are scoped to it so a different
 * backend never resumes another's state. A proxied path is identified by the
 * backend it proxies to.
 */
export const INTENTS_ENV =
  INTENTS_API_MODE === "mock"
    ? "mock"
    : (env("INTENTS_ENV") ??
      originOf(INTENTS_API_URL) ??
      originOf(INTENTS_API_PROXY_TARGET) ??
      "unconfigured");

/**
 * EVM source chains (backend.md §7). They are registered in wagmi so a
 * connected EVM wallet can read balances and send the deposit; the direct
 * USDT bridge keeps its own chain (`ETHEREUM_CHAIN`).
 */
export const INTENTS_EVM_CHAINS = [
  mainnet,
  arbitrum,
  base,
  optimism,
  polygon,
  bsc,
  avalanche,
  gnosis,
] as const;

export type IntentsEvmChainId = (typeof INTENTS_EVM_CHAINS)[number]["id"];

/**
 * Public RPCs per EVM source chain, tried in order (viem `fallback`). Each one
 * answers browser requests from any origin (CORS) and was checked on
 * 2026-12-07. viem's own defaults are not used for Ethereum (`eth.merkle.io`
 * rate-limits browsers) and Polygon (`polygon-rpc.com` no longer serves free
 * traffic). Public endpoints can throttle or close at any time: set
 * `INTENTS_EVM_RPC_URLS` to a keyed provider for production traffic.
 */
const INTENTS_EVM_PUBLIC_RPC_URLS: Record<
  IntentsEvmChainId,
  readonly string[]
> = {
  1: [
    "https://ethereum-rpc.publicnode.com",
    "https://eth.drpc.org",
    "https://1rpc.io/eth",
  ],
  42161: [
    "https://arb1.arbitrum.io/rpc",
    "https://arbitrum-one-rpc.publicnode.com",
    "https://arbitrum.drpc.org",
  ],
  8453: [
    "https://mainnet.base.org",
    "https://base-rpc.publicnode.com",
    "https://base.drpc.org",
  ],
  10: [
    "https://mainnet.optimism.io",
    "https://optimism-rpc.publicnode.com",
    "https://optimism.drpc.org",
  ],
  137: [
    "https://polygon-bor-rpc.publicnode.com",
    "https://polygon.drpc.org",
    "https://1rpc.io/matic",
  ],
  56: ["https://56.rpc.thirdweb.com", "https://bsc-rpc.publicnode.com"],
  43114: [
    "https://api.avax.network/ext/bc/C/rpc",
    "https://avalanche-c-chain-rpc.publicnode.com",
    "https://avalanche.drpc.org",
  ],
  100: [
    "https://rpc.gnosischain.com",
    "https://gnosis-rpc.publicnode.com",
    "https://gnosis.drpc.org",
  ],
};

const RPC_OVERRIDE_ENTRY = /^(\d+)=(https:\/\/\S+)$/;

/**
 * `INTENTS_EVM_RPC_URLS`: comma-separated `<chainId>=<https URL>` entries,
 * e.g. `1=https://eth-mainnet.example/KEY,137=https://polygon.example/KEY`.
 * A chain may be listed more than once; its URLs are tried in that order,
 * before the public ones. Invalid entries are skipped (never logged: URLs may
 * carry API keys).
 */
export function parseEvmRpcOverrides(
  value: string | undefined
): Record<number, string[]> {
  const overrides: Record<number, string[]> = {};
  let skipped = 0;
  for (const entry of (value ?? "").split(",")) {
    const item = entry.trim();
    if (!item) continue;
    const match = RPC_OVERRIDE_ENTRY.exec(item);
    if (!match) {
      skipped += 1;
      continue;
    }
    const chainId = Number(match[1]);
    (overrides[chainId] ??= []).push(match[2]);
  }
  if (skipped)
    console.warn(
      `INTENTS_EVM_RPC_URLS: ${skipped} entr${skipped === 1 ? "y is" : "ies are"} not "<chainId>=<https URL>" and ${skipped === 1 ? "was" : "were"} ignored.`
    );
  return overrides;
}

const INTENTS_EVM_RPC_OVERRIDES = parseEvmRpcOverrides(
  env("INTENTS_EVM_RPC_URLS")
);

/** RPC URLs of an EVM source chain, in the order they are tried. */
export const getIntentsEvmRpcUrls = (
  chainId: IntentsEvmChainId,
  overrides: Record<number, string[]> = INTENTS_EVM_RPC_OVERRIDES
): string[] => [
  ...new Set([
    ...(overrides[chainId] ?? []),
    ...INTENTS_EVM_PUBLIC_RPC_URLS[chainId],
  ]),
];

/**
 * Network reads for non-EVM wallets (balances, Solana blockhashes). Public
 * endpoints by default; set a dedicated RPC for production traffic.
 */
export const INTENTS_SOLANA_RPC_URL =
  env("INTENTS_SOLANA_RPC_URL") ?? "https://api.mainnet-beta.solana.com";
/** Aptos fullnode REST API (balances). */
export const INTENTS_APTOS_API_URL =
  env("INTENTS_APTOS_API_URL") ?? "https://api.mainnet.aptoslabs.com/v1";
/** NEAR JSON-RPC (balances and token storage registration). */
export const INTENTS_NEAR_RPC_URL =
  env("INTENTS_NEAR_RPC_URL") ?? "https://free.rpc.fastnear.com";
/** Esplora-compatible Bitcoin API (balances). */
export const INTENTS_BITCOIN_API_URL =
  env("INTENTS_BITCOIN_API_URL") ?? "https://mempool.space/api";

/**
 * Slippage presets (bps); a custom value is also accepted within
 * `INTENTS_CUSTOM_SLIPPAGE_MAX_BPS`. The backend accepts 0–9999.
 */
export const INTENTS_SLIPPAGE_OPTIONS_BPS = [10, 25, 50, 100, 300] as const;
/** Upper bound of a typed custom slippage (50%). */
export const INTENTS_CUSTOM_SLIPPAGE_MAX_BPS = 5_000;
export const INTENTS_DEFAULT_SLIPPAGE_BPS = 100;

/** Quote previews (backend.md §6.2, §11): debounce typing, ~10 a minute. */
export const INTENTS_PREVIEW_DEBOUNCE_MS = 700;
/** Metadata is cached about a minute and refreshed before confirmation. */
export const INTENTS_METADATA_STALE_MS = 60_000;
/** Client timeout per request (backend.md §11). */
export const INTENTS_REQUEST_TIMEOUT_MS = 15_000;

export const INTENTS_POLL_INTERVALS = {
  /** Used when an operation has no retryAfterMs. */
  defaultMs: 5_000,
  /** retryAfterMs is clamped to this range, then jittered by ±10%. */
  minMs: 1_500,
  maxMs: 60_000,
  /** Network/5xx backoff starts here and doubles up to maxMs. */
  errorInitialMs: 5_000,
} as const;
/** Consecutive 404s before an operation is treated as no longer readable. */
export const INTENTS_NOT_FOUND_LIMIT = 3;
/**
 * WRAPPED with settlement NOT_TRACKED: keep polling this long after the last
 * backend update in case settlement observation starts, then stop.
 */
export const INTENTS_UNTRACKED_SETTLEMENT_POLL_MS = 2 * 60 * 60_000;
/**
 * A deposit can still arrive after the user left the deposit screen (sent
 * from an exchange). Such operations keep being polled until this long after
 * their funding window closed (backend.md §9: late deposits are tracked).
 */
export const INTENTS_LATE_DEPOSIT_POLL_MS = 30 * 60_000;
/** No wallet prompt is started this close to fundingExpiresAt. */
export const INTENTS_FUNDING_SAFETY_MS = 15_000;
/** Bounded wait for the source funding receipt, like the direct bridge. */
export const INTENTS_FUNDING_CONFIRMATIONS = 1;
export const INTENTS_FUNDING_TIMEOUT_MS = 10 * 60_000;
