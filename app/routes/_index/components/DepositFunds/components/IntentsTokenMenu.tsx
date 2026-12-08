import { useMemo, useState } from "react";

import { RButton } from "~/lib/atoms/RButton";
import { RInput } from "~/lib/atoms/RInput/RInput";
import { RTokenIcon } from "~/lib/atoms/RTokenIcon";
import type { IntentsDepositController } from "~/hooks/useIntentsDeposit";
import {
  getIntentNetworkIcon,
  getIntentTokenIcon,
} from "~/lib/intents/intentAssetIcon";
import { fromRawAmount } from "~/lib/intents/intentCatalog";
import { getIntentSymbols } from "~/lib/intents/intentGroups";

import { shortenHash, TokenNetworkIcon } from "./DepositParts";
import {
  formatTokenBalance,
  getIntentTokenListing,
  getIntentTokenSubtitle,
  getIntentTokenTitle,
} from "./intentPickers";
import styles from "./IntentsTokenMenu.module.css";

type IntentsTokenMenuProps = {
  deposit: Pick<
    IntentsDepositController,
    | "catalog"
    | "isBridgeOnly"
    | "selected"
    | "holdings"
    | "walletAddress"
    | "selectAsset"
  >;
  onDone: () => void;
};

/**
 * One list of tokens on every network (the network comes with the token),
 * with a search and symbol chips. Lists only what the connected wallets hold
 * when they hold something (`getIntentTokenListing`); "Show all tokens"
 * keeps paying from another wallet or an exchange possible.
 */
export function IntentsTokenMenu({ deposit, onDone }: IntentsTokenMenuProps) {
  const {
    catalog,
    isBridgeOnly,
    selected,
    holdings,
    walletAddress,
    selectAsset,
  } = deposit;
  const [search, setSearch] = useState("");
  const [symbol, setSymbol] = useState<string | null>(null);
  const [isShowingAll, setIsShowingAll] = useState(false);

  const listing = useMemo(
    () => getIntentTokenListing(catalog.options, holdings, isShowingAll),
    [catalog.options, holdings, isShowingAll]
  );
  const symbols = useMemo(
    () => getIntentSymbols(listing.options),
    [listing.options]
  );
  const activeSymbol = symbol && symbols.includes(symbol) ? symbol : null;
  const query = search.trim().toLowerCase();
  const visible = listing.options.filter(
    (option) =>
      (!activeSymbol || option.asset.symbol === activeSymbol) &&
      (!query ||
        [
          option.asset.symbol,
          option.network.name,
          option.network.key,
          option.asset.contractAddress ?? "",
        ].some((text) => text.toLowerCase().includes(query)))
  );

  const walletLabel = walletAddress
    ? shortenHash(walletAddress)
    : "your wallet";
  // Without 1Click only the direct bridge token is listed.
  const hint = isBridgeOnly
    ? "Other networks are unavailable right now."
    : catalog.status === "loading"
      ? "Loading more networks…"
      : listing.isScanning
        ? "Checking your balances…"
        : walletAddress && listing.isEvmScanEmpty
          ? `No supported assets found in ${walletLabel}. You can still pay from another wallet or an exchange.`
          : null;

  const handleSelect = (assetId: string) => {
    if (assetId !== selected?.assetId) selectAsset(assetId);
    onDone();
  };

  return (
    <div className={styles.menu}>
      <RInput
        aria-label="Search token"
        autoComplete="off"
        icon="search"
        iconSize="small"
        onChange={(event) => setSearch(event.target.value)}
        placeholder="Search token or network"
        type="search"
        value={search}
      />
      <div aria-label="Filter by token" className={styles.chips} role="group">
        {[null, ...symbols].map((item) => (
          <button
            aria-pressed={activeSymbol === item}
            className={styles.chip}
            data-active={activeSymbol === item || undefined}
            key={item ?? "all"}
            onClick={() => setSymbol(item)}
            type="button"
          >
            {item ?? "All"}
          </button>
        ))}
      </div>
      {hint && (
        <p aria-live="polite" className={styles.hint}>
          {hint}
        </p>
      )}
      {visible.length === 0 ? (
        <p className={styles.hint} role="status">
          No token matches your search.
        </p>
      ) : (
        <div aria-label="Tokens" className={styles.list} role="listbox">
          {visible.map((option) => {
            const balance = holdings.balances.get(option.assetId);
            return (
              <button
                aria-selected={option.assetId === selected?.assetId}
                className={styles.row}
                data-selected={
                  option.assetId === selected?.assetId || undefined
                }
                key={option.assetId}
                onClick={() => handleSelect(option.assetId)}
                role="option"
                type="button"
              >
                <TokenNetworkIcon
                  network={
                    <RTokenIcon
                      label={option.network.name}
                      size="small"
                      src={getIntentNetworkIcon(option.network.key)}
                    />
                  }
                  token={
                    <RTokenIcon
                      label={option.asset.symbol}
                      size="large"
                      src={getIntentTokenIcon(
                        option.asset.symbol,
                        option.asset.coingeckoId
                      )}
                    />
                  }
                />
                <span className={styles.rowCopy}>
                  <span className={styles.rowTitle}>
                    {getIntentTokenTitle(option, catalog.options)}
                  </span>
                  <span className={styles.rowSubtitle}>
                    {getIntentTokenSubtitle(option)}
                  </span>
                </span>
                {balance ? (
                  <span className={styles.rowValue}>
                    {formatTokenBalance(
                      fromRawAmount(balance.toString(), option.asset.decimals)
                    )}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      )}
      {listing.canFilter && (
        <RButton
          className={styles.toggle}
          onClick={() => setIsShowingAll((current) => !current)}
          size="small"
          tone="black"
          variant="secondary"
        >
          {isShowingAll ? "Only tokens with balance" : "Show all tokens"}
        </RButton>
      )}
    </div>
  );
}
