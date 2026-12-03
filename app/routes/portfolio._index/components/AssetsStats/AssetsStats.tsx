import { useMemo } from "react";

import { AssetsChart } from "./AssetsChart";
import { AssetsTable } from "./AssetsTable";
import styles from "./styles.module.css";
import type { WalletPortfolioAssetType } from "~/lib/apis/rwa/wallet/wallet.types";
import { toTokenSlug } from "~/lib/assets";
import { useTokensContext } from "~/providers/TokensProvider/tokens.provider";

type AssetsStatsProps = {
  assets: WalletPortfolioAssetType[];
  portfolioTotal: number;
};

export function AssetsStats({ assets, portfolioTotal }: AssetsStatsProps) {
  const { tokensMetadata } = useTokensContext();

  // The portfolio API's symbol may differ in case from the token's own
  // (e.g. "wusdt" for wUSDT): show the token metadata symbol, as the wallet
  // widget does, and the API's only for tokens without metadata
  const assetsWithSymbols = useMemo(
    () =>
      assets.map((asset) => {
        const metadataSymbol = (
          tokensMetadata[toTokenSlug(asset.token_address)] ??
          tokensMetadata[asset.token_address]
        )?.symbol;

        return metadataSymbol ? { ...asset, symbol: metadataSymbol } : asset;
      }),
    [assets, tokensMetadata]
  );

  return (
    <section className={styles.stats} aria-label="Portfolio assets">
      <AssetsTable assets={assetsWithSymbols} />
      <AssetsChart
        assets={assetsWithSymbols}
        portfolioTotal={portfolioTotal}
      />
    </section>
  );
}
