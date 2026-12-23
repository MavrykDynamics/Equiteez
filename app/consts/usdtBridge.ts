import { getAddress, parseGwei, type Address } from "viem";
import { arbitrumSepolia } from "wagmi/chains";
import { z } from "zod";

import type { AssetMetadataBase, TokenMetadata } from "~/lib/metadata/types";
import { TokenStandardsEnum } from "~/lib/metadata/types";

import allowlistSnapshot from "./bridgeAllowlist.basenet.json";

/**
 * Equiteez bridge allowlist (basenet). The committed snapshot is refreshed
 * with `npm run sync:bridge-allowlist` (the admin host has no CORS headers,
 * so the app cannot read it at runtime). An entry this app cannot use fails
 * at import, so a bad snapshot breaks the build instead of a deposit.
 */
const tokenSchema = z.object({
  symbol: z.string().min(1),
  address: z.string().min(1),
  standard: z.string(),
  token_id: z.number().int().nonnegative().optional(),
  decimals: z.number().int().min(0).max(255),
});
const sideSchema = z.object({
  network: z.string().min(1),
  wrapped_bridges: z.array(z.string().min(1)).min(1),
  tokens: z.array(tokenSchema).min(1),
});
const allowlistSchema = z.object({
  schema_version: z.literal(1),
  updated_at: z.string(),
  evm: sideSchema.extend({ chain_id: z.number().int().positive() }),
  mavryk: sideSchema,
});

const allowlist = allowlistSchema.parse(allowlistSnapshot);

const findToken = (
  side: z.infer<typeof sideSchema>,
  symbol: string,
  standard: string
) => {
  const token = side.tokens.find(
    (item) => item.symbol === symbol && item.standard === standard
  );
  if (!token)
    throw new Error(
      `Bridge allowlist has no ${standard} ${symbol} on ${side.network}.`
    );
  return token;
};

// wagmi and the transaction history are configured for Arbitrum Sepolia only.
if (allowlist.evm.chain_id !== arbitrumSepolia.id)
  throw new Error(
    `Bridge allowlist chain ${allowlist.evm.chain_id} is not Arbitrum Sepolia.`
  );
if (allowlist.mavryk.network !== "basenet")
  throw new Error(
    `Bridge allowlist Mavryk network ${allowlist.mavryk.network} is not basenet.`
  );

const sourceToken = findToken(allowlist.evm, "USDT", "erc20");
const destinationToken = findToken(allowlist.mavryk, "wUSDT", "fa2");

// Mock: the API returns no icon for wUSDT yet, so this is the thumbnailUri of
// the token's own on-chain metadata. Remove once the API sends it.
export const USDT_ICON_URI =
  "https://mavryk-web-content.s3.ap-southeast-1.amazonaws.com/assets/USDT.png";

// Bridge Basenet/ArbSep deployment: Mock USDT (Arbitrum Sepolia) -> wUSDT (Basenet).
export const USDT_BRIDGE = {
  approvalConfirmations: 1,
  lockConfirmations: 3,
  chainId: arbitrumSepolia.id,
  chainName: "Arbitrum Sepolia",
  // Arbitrum Sepolia's base fee sits at ~0.02 gwei; a tighter max fee can be
  // rejected when the base fee ticks up between estimation and inclusion.
  minMaxFeePerGas: parseGwei("0.025"),
  /** The EVM WrapBridge (`wrapToken`); the minter bridges have no `wrapToken`. */
  address: getAddress(allowlist.evm.wrapped_bridges[0]),
  destinationNetwork: "basenet",
  sourceToken: {
    address: getAddress(sourceToken.address) as Address,
    name: "Mock USDT",
    symbol: sourceToken.symbol,
    decimals: sourceToken.decimals,
  } satisfies AssetMetadataBase,
  destinationToken: {
    address: destinationToken.address,
    id: String(destinationToken.token_id ?? 0),
    name: "Tether USDT",
    symbol: destinationToken.symbol,
    decimals: destinationToken.decimals,
    standard: TokenStandardsEnum.Fa2,
  } satisfies TokenMetadata,
} as const;

export const USDT_BRIDGE_DESTINATION_SLUG = `${USDT_BRIDGE.destinationToken.address}_${USDT_BRIDGE.destinationToken.id}`;

// The Basenet launchpad still quotes primary sales in the previous bridge's wUSDT.
// Keep it separate from the bridge destination until the launchpad is migrated.
export const PRIMARY_PURCHASE_QUOTE_TOKEN = {
  ...USDT_BRIDGE.destinationToken,
  address: "KT1Pn5Zpx1bJx5H51btk92pfwvUMCKtp2Q2v",
} as const satisfies TokenMetadata;

export const PRIMARY_PURCHASE_QUOTE_TOKEN_SLUG = `${PRIMARY_PURCHASE_QUOTE_TOKEN.address}_${PRIMARY_PURCHASE_QUOTE_TOKEN.id}`;
