import { useMemo } from "react";

import { AssetsChart } from "./AssetsChart";
import { AssetsTable } from "./AssetsTable";
import styles from "./styles.module.css";
import type { WalletPortfolioAssetType } from "~/lib/apis/rwa/wallet/wallet.types";
import {
  createMetadataByAddress,
  getPortfolioAssetMetadata,
} from "~/lib/metadata/portfolioAssetMetadata";
import { useTokensContext } from "~/providers/TokensProvider/tokens.provider";

type AssetsStatsProps = {
  assets: WalletPortfolioAssetType[];
  portfolioTotal: number;
};

export function AssetsStats({ assets, portfolioTotal }: AssetsStatsProps) {
  const { tokensMetadata } = useTokensContext();

  // The token's own symbol, as the wallet widget shows it: the API's may
  // differ in case (e.g. "wusdt" for wUSDT)
  const assetsWithSymbols = useMemo(() => {
    const metadataByAddress = createMetadataByAddress(tokensMetadata);

    return assets.map((asset) => ({
      ...asset,
      symbol: getPortfolioAssetMetadata(asset, metadataByAddress).symbol,
    }));
  }, [assets, tokensMetadata]);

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
