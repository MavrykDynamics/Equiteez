import type { WalletPortfolioAssetType } from "~/lib/apis/rwa/wallet/wallet.types";

import {
  createFallbackTokenMetadata,
  MVRK_CONTRACT_ADDRESS,
  MVRK_METADATA,
} from "./defaults";
import type { TokenMetadata } from "./types";

/** Token metadata by contract address, whatever the token id */
export const createMetadataByAddress = (
  tokensMetadata: StringRecord<TokenMetadata>
) =>
  new Map(
    Object.values(tokensMetadata).map((metadata) => [
      metadata.address,
      metadata,
    ])
  );

/**
 * MVRK, from `category` (API v0.26.0); a backend without `listed` sends no
 * category, so there it is MVRK's contract address
 */
export const isNativePortfolioAsset = (asset: WalletPortfolioAssetType) =>
  asset.listed === undefined
    ? asset.token_address === MVRK_CONTRACT_ADDRESS
    : asset.category === "native";

/**
 * The token metadata for an asset of the RWA portfolio endpoint. The API's
 * symbol and name may differ from the token's own (e.g. "wusdt" for wUSDT),
 * so they are used only for a token without metadata.
 */
export const getPortfolioAssetMetadata = (
  asset: WalletPortfolioAssetType,
  metadataByAddress: Map<string, TokenMetadata>
): TokenMetadata =>
  isNativePortfolioAsset(asset)
    ? MVRK_METADATA
    : (metadataByAddress.get(asset.token_address) ??
      createFallbackTokenMetadata({
        address: asset.token_address,
        name: asset.name,
        symbol: asset.symbol,
        thumbnailUri: asset.icon ?? undefined,
      }));
