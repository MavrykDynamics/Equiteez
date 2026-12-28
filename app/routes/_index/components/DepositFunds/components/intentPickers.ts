import { BigNumber } from "bignumber.js";

import type { IntentSourceOption } from "~/lib/intents/intentCatalog";
import { groupIntentNetworks } from "~/lib/intents/intentGroups";
import {
  filterHeldOptions,
  hasFundedResult,
  isHoldingsScanEmpty,
  isScanningHoldings,
  type IntentHoldings,
} from "~/lib/intents/intentHoldings";
import { isIntentBridgeOption } from "~/lib/intents/intentBridge";

import { formatDepositAmount } from "./depositFormat";

/** "15,500.00", "0.1234": two to four decimals, rounded down. */
export const formatTokenBalance = (balance: BigNumber) =>
  formatDepositAmount(balance.decimalPlaces(4, BigNumber.ROUND_DOWN));

/** Coins of the external flow, with the networks each can be sent on. */
export function groupIntentCoins(options: readonly IntentSourceOption[]) {
  const coins = new Map<string, IntentSourceOption[]>();
  for (const option of options) {
    if (isIntentBridgeOption(option)) continue;
    const coin = coins.get(option.asset.symbol) ?? [];
    coin.push(option);
    coins.set(option.asset.symbol, coin);
  }
  return [...coins].map(([symbol, coinOptions]) => ({
    symbol,
    options: coinOptions,
    networkCount: new Set(coinOptions.map((option) => option.network.key)).size,
  }));
}

/**
 * Symbols are not unique, even on one network: a duplicate shows its
 * contract so the user can tell them apart.
 */
export function getIntentTokenTitle(
  option: IntentSourceOption,
  options: readonly IntentSourceOption[]
) {
  const { symbol, contractAddress } = option.asset;
  const isDuplicate = options.some(
    (item) =>
      item !== option &&
      item.network.key === option.network.key &&
      item.asset.symbol === symbol
  );
  return isDuplicate && contractAddress
    ? `${symbol} (${contractAddress.slice(0, 6)}…${contractAddress.slice(-4)})`
    : symbol;
}

export const getIntentTokenSubtitle = (option: IntentSourceOption) =>
  option.asset.kind === "native"
    ? `${option.network.name} · native`
    : option.network.name;

export type IntentTokenListing = {
  /** Tokens to list, networks in table order (EVM first). */
  options: IntentSourceOption[];
  /** Something is held, so "Show all tokens" can lift the filter. */
  canFilter: boolean;
  isScanning: boolean;
  /** The EVM wallet was read and holds none of the EVM assets. */
  isEvmScanEmpty: boolean;
};

/**
 * Tokens of every network for the one token picker. With a connected wallet
 * that holds some of them, only what it can pay with is listed:
 * - EVM networks (wallet connected in step 1): only held, or unreadable,
 *   assets, once any EVM asset is held.
 * - Solana, NEAR, Aptos, Bitcoin (wallet connected after picking): always
 *   listed; a scanned network lists only its held, or unreadable, assets.
 * Nothing unchecked is ever hidden, and `isShowingAll` lifts the filter.
 */
export function getIntentTokenListing(
  options: readonly IntentSourceOption[],
  holdings: IntentHoldings,
  isShowingAll: boolean
): IntentTokenListing {
  const evm = options.filter((option) => option.network.family === "evm");
  const isEvmFunded = hasFundedResult(holdings, evm);
  let canFilter = isEvmFunded;
  const listed = groupIntentNetworks(options).flatMap(
    ({ network, options: group }) => {
      const isFunded =
        network.family === "evm"
          ? isEvmFunded
          : hasFundedResult(holdings, group);
      if (!isFunded) return group;
      canFilter = true;
      return isShowingAll ? group : filterHeldOptions(group, holdings);
    }
  );
  return {
    options: listed,
    canFilter,
    isScanning: isScanningHoldings(holdings, options),
    isEvmScanEmpty: isHoldingsScanEmpty(holdings, evm),
  };
}
