/** Small pieces shared by the wallet panel's home and asset views. */
import { useCallback, useEffect, useState } from "react";
import clsx from "clsx";

import {
  EXTERNAL_LINK_REL,
  NEW_TAB_TARGET,
  TRADE_MVRK_LINK,
} from "~/consts/links.const";

import type { WalletPanelAsset } from "./useWalletPanelAssets";
import styles from "./DynamicWalletPanel.module.css";

/** The network the app signs on (RPC_NODE_CHAIN_IDS: Basenet only) */
export const NETWORK_LABEL = "Mavryk Basenet";

/**
 * "EQTZ asset" on an RWA; a listed token's standard ("MRC-20") from the API;
 * none on MVRK and other assets
 */
export function AssetBadge({
  asset,
}: {
  asset: Pick<WalletPanelAsset, "kind" | "standardLabel">;
}) {
  const label =
    asset.kind === "eqtz"
      ? "EQTZ asset"
      : asset.kind === "listed"
        ? asset.standardLabel
        : null;

  return label ? (
    <span className={styles.badge} data-kind={asset.kind}>
      {label}
    </span>
  ) : null;
}

/** "Buy" pill next to MVRK: opens the MVRK / USDT market on Gate */
export function BuyMvrkLink({ className }: { className?: string }) {
  return (
    <a
      aria-label="Buy MVRK on Gate"
      className={clsx(styles.buyLink, className)}
      href={TRADE_MVRK_LINK}
      rel={EXTERNAL_LINK_REL}
      target={NEW_TAB_TARGET}
    >
      Buy
    </a>
  );
}

/** A zero or missing price means no price source, not a worthless asset */
export const hasPrice = (asset: WalletPanelAsset) =>
  Boolean(asset.priceUsd?.gt(0) || asset.valueUsd?.gt(0));

/** What a hidden amount shows instead of the number */
export const HIDDEN_VALUE = "****";

const hiddenValuesKey = (address: string) =>
  `equiteez:wallet-panel:hide-values:${address}`;

const readHiddenValues = (address: string) => {
  try {
    return localStorage.getItem(hiddenValuesKey(address)) === "true";
  } catch {
    return false;
  }
};

/** "Hide values" per wallet address, remembered in localStorage */
export function useHiddenValues(address: string) {
  const [isHidden, setIsHidden] = useState(() => readHiddenValues(address));

  // Another wallet while the panel is mounted: read that wallet's choice
  useEffect(() => setIsHidden(readHiddenValues(address)), [address]);

  const toggle = useCallback(() => {
    setIsHidden((wasHidden) => {
      const nextHidden = !wasHidden;
      try {
        localStorage.setItem(hiddenValuesKey(address), String(nextHidden));
      } catch {
        // Storage blocked: the choice lasts until the panel closes
      }
      return nextHidden;
    });
  }, [address]);

  return [isHidden, toggle] as const;
}
