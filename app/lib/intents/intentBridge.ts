import { USDT_BRIDGE } from "~/consts/usdtBridge";
import { MavrykChainId } from "~/lib/mavryk/types";

import type { IntentDestination, IntentSourceOption } from "./intentCatalog";
import { INTENT_BRIDGE_NETWORK } from "./intentNetworks";

/**
 * USDT on the bridge chain, paid through Equiteez's own EVM WrapBridge
 * (`wrapToken`, `app/contracts/usdtBridge.contract.ts`) instead of 1Click:
 * no swap, no deposit address, the wallet approves and locks the tokens and
 * the bridge mints wUSDT 1:1 on Mavryk. Built from the bridge allowlist, so
 * it is offered even when the 1Click metadata is unavailable.
 */
const assetId = `bridge:${USDT_BRIDGE.chainId}:${USDT_BRIDGE.sourceToken.address.toLowerCase()}`;

export const INTENT_BRIDGE_OPTION: IntentSourceOption = {
  assetId,
  route: "bridge",
  asset: {
    assetId,
    network: INTENT_BRIDGE_NETWORK.key,
    family: "evm",
    evmChainId: String(USDT_BRIDGE.chainId),
    depositMode: "SIMPLE",
    kind: "token",
    contractAddress: USDT_BRIDGE.sourceToken.address,
    symbol: USDT_BRIDGE.sourceToken.symbol,
    decimals: USDT_BRIDGE.sourceToken.decimals,
    coingeckoId: "tether",
  },
  network: INTENT_BRIDGE_NETWORK,
  evmToken: USDT_BRIDGE.sourceToken.address,
};

/** What the WrapBridge mints on Mavryk. */
export const INTENT_BRIDGE_DESTINATION: IntentDestination = {
  tokenAddress: USDT_BRIDGE.destinationToken.address,
  tokenId: USDT_BRIDGE.destinationToken.id,
  symbol: USDT_BRIDGE.destinationToken.symbol,
  decimals: USDT_BRIDGE.destinationToken.decimals,
  mavrykChainId: MavrykChainId.Basenet,
};

/** Bridge finality after the lock transaction (as on the widget card). */
export const INTENT_BRIDGE_TIME_ESTIMATE = "3–5 min";

export const isIntentBridgeOption = (
  option: IntentSourceOption | null | undefined
) => option?.route === "bridge";
