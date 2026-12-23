import {
  createConfig,
  createStorage,
  fallback,
  http,
  type Transport,
} from "wagmi";
import { arbitrumSepolia } from "wagmi/chains";

import { getIntentsEvmRpcUrls, INTENTS_EVM_CHAINS } from "~/consts/intents";
import { USDT_BRIDGE } from "~/consts/usdtBridge";

import { createEthereumWalletConnectors } from "./ethereum.wallets.client";

export const ETHEREUM_CHAIN = arbitrumSepolia;
export const ETHEREUM_RPC_URL =
  process.env.ETHEREUM_RPC_URL?.trim() ||
  "https://sepolia-rollup.arbitrum.io/rpc";
export const WALLETCONNECT_PROJECT_ID =
  process.env.WALLETCONNECT_PROJECT_ID?.trim() ||
  "a41a5ab5fcd42d5ce23e73f62de5beed";
export const ETHEREUM_APP_NAME = "Equiteez";

export const ETHEREUM_DEPOSIT_TOKEN = USDT_BRIDGE.sourceToken;

export const ETHEREUM_DEPOSIT_ASSET_SLUG = `eip155:${arbitrumSepolia.id}:${ETHEREUM_DEPOSIT_TOKEN.address}`;

export function createEthereumConfig() {
  // The direct bridge chain stays first (default); the 1Click EVM source
  // chains follow (reads and wallet sends only). Each tries its RPCs in order
  // and moves on when one fails, is rate-limited or blocks the browser.
  // Wrong-network checks for the direct bridge still compare to ETHEREUM_CHAIN.
  const intentChains = INTENTS_EVM_CHAINS;
  return createConfig({
    chains: [arbitrumSepolia, ...intentChains],
    // `.client` module: undefined on the server, which renders without wallets.
    connectors:
      typeof window === "undefined"
        ? []
        : createEthereumWalletConnectors({
            appName: ETHEREUM_APP_NAME,
            projectId: WALLETCONNECT_PROJECT_ID,
          }),
    ssr: true,
    storage: createStorage({
      key: "equiteez.ethereum",
      storage: typeof window !== "undefined" ? window.localStorage : undefined,
    }),
    transports: {
      [arbitrumSepolia.id]: http(ETHEREUM_RPC_URL),
      ...(Object.fromEntries(
        intentChains.map((chain) => [
          chain.id,
          fallback(getIntentsEvmRpcUrls(chain.id).map((url) => http(url))),
        ])
      ) as Record<(typeof intentChains)[number]["id"], Transport>),
    },
  });
}
