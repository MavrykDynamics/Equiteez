import { useMemo, useState } from "react";

import { RButton } from "~/lib/atoms/RButton";
import { RInput } from "~/lib/atoms/RInput/RInput";
import type { IntentsDepositController } from "~/hooks/useIntentsDeposit";
import { fromRawAmount } from "~/lib/intents/intentCatalog";
import { getIntentSymbols } from "~/lib/intents/intentGroups";

import { DepositMenuRow } from "./DepositMenuRow";
import { shortenHash, SourceTokenIcon } from "./DepositParts";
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
  /** The default selection is not a pick: no row is marked until one is. */
  isTokenPicked?: boolean;
  /** Called with every pick, before `onDone`. */
  onPicked?: () => void;
  /** "You can also send from an external wallet", when nothing matches. */
  onSendExternal?: () => void;
  onDone: () => void;
};

/**
 * One list of tokens on every network (the network comes with the token),
 * with a search and symbol chips. Lists only what the connected wallets hold
 * when they hold something (`getIntentTokenListing`); "Show all tokens"
 * keeps paying from another wallet or an exchange possible.
 */
export function IntentsTokenMenu({
  deposit,
  isTokenPicked = true,
  onPicked,
  onSendExternal,
  onDone,
}: IntentsTokenMenuProps) {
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

  const selectedId = isTokenPicked ? selected?.assetId : undefined;
  const handleSelect = (assetId: string) => {
    // The first pick is always reported, even of the asset already selected
    // by default: it stops the switch to the first funded asset.
    if (assetId !== selectedId) selectAsset(assetId);
    onPicked?.();
    onDone();
  };

  return (
    <div className={styles.menu}>
      <RInput
        aria-label="Search token"
        autoComplete="off"
        className={styles.search}
        icon="search"
        iconSize="small"
        onChange={(event) => setSearch(event.target.value)}
        placeholder="Search Token"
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
        <p className={styles.empty} role="status">
          No match.
          {onSendExternal && !isBridgeOnly && (
            <>
              {" "}
              You can also{" "}
              <button
                className={styles.link}
                onClick={onSendExternal}
                type="button"
              >
                send from an external wallet
              </button>
              .
            </>
          )}
        </p>
      ) : (
        <div aria-label="Tokens" className={styles.list} role="listbox">
          {visible.map((option) => {
            const balance = holdings.balances.get(option.assetId);
            return (
              <DepositMenuRow
                icon={<SourceTokenIcon option={option} />}
                isSelected={option.assetId === selectedId}
                key={option.assetId}
                onClick={() => handleSelect(option.assetId)}
                subtitle={getIntentTokenSubtitle(option)}
                title={getIntentTokenTitle(option, catalog.options)}
                value={
                  balance
                    ? formatTokenBalance(
                        fromRawAmount(balance.toString(), option.asset.decimals)
                      )
                    : undefined
                }
              />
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
