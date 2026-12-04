/** Small pieces shared by the wallet panel's home and asset views. */
import {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import clsx from "clsx";

import { RIcon } from "~/lib/atoms/RIcon";
import useCopyToClipboard from "~/lib/ui/useCopyToClipboard";
import useTippy from "~/lib/ui/useTippy";
import {
  EXTERNAL_LINK_REL,
  NEW_TAB_TARGET,
  NEXUS_LINK,
  TRADE_MVRK_LINK,
} from "~/consts/links.const";

import type { WalletPanelAsset } from "./useWalletPanelAssets";
import styles from "./DynamicWalletPanel.module.css";

/** The network the app signs on (RPC_NODE_CHAIN_IDS: Basenet only) */
export const NETWORK_LABEL = "Mavryk Basenet";

export const getNexusUrl = (address: string) =>
  `${NEXUS_LINK}/explorer/${address.startsWith("KT") ? "contract" : "account"}/${address}`;

const tooltip = (content: string) => ({
  animation: "shift-away-subtle",
  content,
  hideOnClick: false,
  placement: "top" as const,
  theme: "operation-hash",
  trigger: "mouseenter focus",
});

type AddressWithActionsProps = {
  address: string;
  /** The address as shown: full or shortened */
  children: ReactNode;
  className?: string;
};

/**
 * The wallet address on the home card: copy and "open in Nexus" behave like
 * the TX HASH cell of the transaction history (OperationHash, used as is on
 * the asset sheet), with the card's black icons from Figma ("icon/copy",
 * "icon/link"), pushed to the right edge 8px apart.
 */
export function AddressWithActions({
  address,
  children,
  className,
}: AddressWithActionsProps) {
  // "Copied!" for 2 seconds after a copy, like OperationHash
  const { copied, setCopied } = useCopyToClipboard();
  const copyTooltipRef = useTippy<HTMLButtonElement>(
    useMemo(() => tooltip(copied ? "Copied!" : "Copy address"), [copied])
  );

  const handleCopy = async () => {
    if (!navigator.clipboard) {
      console.error("AddressWithActions: the clipboard is not available");
      return;
    }

    try {
      await navigator.clipboard.writeText(address);
      setCopied(true);
    } catch (error) {
      // Leave the label as it is: nothing was copied
      console.error("AddressWithActions: copy failed", error);
    }
  };
  const nexusTooltipRef = useTippy<HTMLAnchorElement>(
    useMemo(() => tooltip("Open on Nexus"), [])
  );

  return (
    <span className={clsx(styles.address, className)}>
      <button
        aria-label="Copy address"
        className={styles.addressCopy}
        onClick={() => void handleCopy()}
        ref={copyTooltipRef}
        type="button"
      >
        {children}
        <RIcon aria-hidden="true" name="copy-16" size="small" />
      </button>
      <a
        aria-label="View in Nexus"
        className={styles.addressLink}
        href={getNexusUrl(address)}
        ref={nexusTooltipRef}
        rel="noreferrer"
        target="_blank"
      >
        <RIcon aria-hidden="true" name="link-16" size="small" />
      </a>
    </span>
  );
}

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
