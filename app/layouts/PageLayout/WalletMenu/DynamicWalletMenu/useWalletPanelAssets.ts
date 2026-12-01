/**
 * The assets the email wallet panel lists: the same ones the Portfolio page
 * shows (the RWA portfolio endpoint), grouped as MVRK, EQTZ assets, listed
 * tokens and, apart under a warning, other assets (API v0.26.0 `listed`).
 */
import { useMemo } from "react";
import BigNumber from "bignumber.js";

import { stablecoinContract } from "~/consts/contracts";
import { USDT_BRIDGE } from "~/consts/usdtBridge";
import { toTokenSlug } from "~/lib/assets";
import {
  MVRK_ASSET_SLUG,
  MVRK_CONTRACT_ADDRESS,
  MVRK_METADATA,
  type TokenMetadata,
} from "~/lib/metadata";
import { createFallbackTokenMetadata } from "~/lib/metadata/defaults";
import type { WalletPortfolioAssetType } from "~/lib/apis/rwa/wallet/wallet.types";
import { usePortfolioContext } from "~/providers/PortfolioProvider/portfolio.provider";
import { useTokensContext } from "~/providers/TokensProvider/tokens.provider";

/** "listed": a token the platform vouches for; "other": any other token */
export type WalletPanelAssetKind = "native" | "eqtz" | "listed" | "other";

export type WalletPanelAsset = {
  kind: WalletPanelAssetKind;
  /** The badge on a listed token, e.g. "MRC-20"; null for none */
  standardLabel: string | null;
  metadata: TokenMetadata;
  /** For AssetIcon: "mav" for MVRK, the token slug otherwise */
  iconSlug: string;
  /** The slug WithdrawFlow uses for this asset */
  tokenSlug: string;
  balance: BigNumber;
  valueUsd: BigNumber | null;
  priceUsd: BigNumber | null;
};

// Only for a backend older than v0.26.0, which sends no `listed`
const STABLECOIN_ADDRESSES = new Set([
  stablecoinContract,
  USDT_BRIDGE.destinationToken.address,
]);

const KNOWN_STANDARDS = new Set(["mrc-10", "mrc-20", "mrc-30"]);

const KIND_ORDER: Record<WalletPanelAssetKind, number> = {
  native: 0,
  eqtz: 1,
  listed: 2,
  other: 3,
};

/**
 * The group, from `category` and `listed` (v0.26.0). Without `listed` (an
 * older backend) it falls back to the known contract addresses.
 */
const getKind = (asset: WalletPortfolioAssetType): WalletPanelAssetKind => {
  if (asset.listed === undefined) {
    return asset.token_address === MVRK_CONTRACT_ADDRESS
      ? "native"
      : STABLECOIN_ADDRESSES.has(asset.token_address)
        ? "listed"
        : "eqtz";
  }

  if (asset.category === "native") return "native";
  if (asset.category === "rwa") return "eqtz";

  return asset.listed ? "listed" : "other";
};

/** "mrc-20" → "MRC-20"; an unknown standard shows no badge */
const getStandardLabel = (standard: string | null | undefined) =>
  standard && KNOWN_STANDARDS.has(standard) ? standard.toUpperCase() : null;

const toFiniteOrNull = (value: number | null | undefined) =>
  typeof value === "number" && Number.isFinite(value)
    ? new BigNumber(value)
    : null;

export function useWalletPanelAssets() {
  const { portfolio, isPortfolioLoading } = usePortfolioContext();
  const { tokensMetadata } = useTokensContext();

  const assets = useMemo<WalletPanelAsset[]>(() => {
    const metadataByAddress = new Map(
      Object.values(tokensMetadata).map((metadata) => [
        metadata.address,
        metadata,
      ])
    );
    const seen = new Set<string>();

    return (portfolio?.assets ?? [])
      .reduce<WalletPanelAsset[]>((result, asset) => {
        const kind = getKind(asset);
        const metadata =
          kind === "native"
            ? MVRK_METADATA
            : (metadataByAddress.get(asset.token_address) ??
              createFallbackTokenMetadata({
                address: asset.token_address,
                name: asset.name,
                symbol: asset.symbol,
                thumbnailUri: asset.icon ?? undefined,
              }));
        const tokenSlug = toTokenSlug(metadata.address, metadata.id);

        if (seen.has(tokenSlug)) return result;
        seen.add(tokenSlug);

        result.push({
          kind,
          standardLabel: getStandardLabel(asset.token_standard),
          metadata,
          iconSlug: kind === "native" ? MVRK_ASSET_SLUG : tokenSlug,
          tokenSlug,
          balance: toFiniteOrNull(asset.balance) ?? new BigNumber(0),
          valueUsd: toFiniteOrNull(asset.value),
          priceUsd: toFiniteOrNull(asset.price),
        });

        return result;
      }, [])
      .sort(
        (left, right) =>
          KIND_ORDER[left.kind] - KIND_ORDER[right.kind] ||
          (right.valueUsd ?? new BigNumber(0)).comparedTo(
            left.valueUsd ?? new BigNumber(0)
          )
      );
  }, [portfolio?.assets, tokensMetadata]);

  return { assets, isLoading: isPortfolioLoading };
}
