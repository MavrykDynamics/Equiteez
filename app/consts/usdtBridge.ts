import type { AssetMetadataBase, TokenMetadata } from "~/lib/metadata/types";
import { TokenStandardsEnum } from "~/lib/metadata/types";

// Mock: the API returns no icon for wUSDT yet, so this is the thumbnailUri of
// the token's own on-chain metadata. Remove once the API sends it.
export const USDT_ICON_URI =
  "https://mavryk-web-content.s3.ap-southeast-1.amazonaws.com/assets/USDT.png";

// mavryk-bridge/app/config/bridge.ts: ETH_ERC20_1 -> MAV_WRAPPED_ERC20.
// USDT / wUSDT pair from the basenet bridge allowlist (Arbitrum Sepolia).
export const USDT_BRIDGE = {
  approvalConfirmations: 1,
  lockConfirmations: 3,
  chainId: 421614,
  address: "0xB9ACe3a710373220164C1b0109D58610e1299F0E",
  destinationNetwork: "basenet",
  sourceToken: {
    address: "0x2f09069DA0f963b57369Af44bBE1CD9f30A41728",
    name: "Mock USDT",
    symbol: "USDT",
    decimals: 18,
  } as const satisfies AssetMetadataBase,
  destinationToken: {
    address: "KT1FhZmvucwzh7p4unyS6memW5hkpUivMmFA",
    id: "0",
    name: "Tether USDT",
    symbol: "wUSDT",
    decimals: 6,
    standard: TokenStandardsEnum.Fa2,
    thumbnailUri: USDT_ICON_URI,
  } as const satisfies TokenMetadata,
} as const;

export const USDT_BRIDGE_DESTINATION_SLUG = `${USDT_BRIDGE.destinationToken.address}_${USDT_BRIDGE.destinationToken.id}`;
