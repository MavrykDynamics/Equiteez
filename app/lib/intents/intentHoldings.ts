import type { IntentSourceOption } from "./intentCatalog";
import {
  getIntentSymbols,
  groupIntentNetworks,
  type IntentNetworkGroup,
} from "./intentGroups";

/**
 * What the connected wallets hold of the 1Click source assets, read from the
 * networks (not from the wallets). Deposit Funds uses it to list only the
 * networks and assets the user can pay with.
 */
export type IntentHoldings = {
  /**
   * `assetId` → balance in base units; `null` when the read failed. Assets
   * that were not scanned (no wallet on their network) are missing.
   */
  balances: ReadonlyMap<string, bigint | null>;
  /** Network keys whose scan is still running. */
  loadingNetworks: ReadonlySet<string>;
  /** Network keys whose scan failed entirely. */
  failedNetworks: ReadonlySet<string>;
};

export type IntentHoldingStatus = "funded" | "empty" | "unknown";

export const emptyIntentHoldings: IntentHoldings = {
  balances: new Map(),
  loadingNetworks: new Set(),
  failedNetworks: new Set(),
};

/** One EVM chain's reads: native balances and ERC-20 `balanceOf` calls. */
export type IntentEvmScan = {
  chainId: number;
  networkKey: string;
  nativeAssetIds: string[];
  tokens: { assetId: string; address: `0x${string}` }[];
};

/**
 * Reads per EVM chain, in the order the options come. Non-EVM options and
 * EVM tokens without an EVM contract (`evmToken` unset) are not scanned.
 */
export function getEvmScanPlan(
  options: readonly IntentSourceOption[]
): IntentEvmScan[] {
  const scans = new Map<number, IntentEvmScan>();
  for (const option of options) {
    const chainId = option.network.evmChainId;
    if (option.network.family !== "evm" || !chainId || !option.evmToken)
      continue;
    const scan = scans.get(chainId) ?? {
      chainId,
      networkKey: option.network.key,
      nativeAssetIds: [],
      tokens: [],
    };
    if (option.evmToken === "native") scan.nativeAssetIds.push(option.assetId);
    else
      scan.tokens.push({ assetId: option.assetId, address: option.evmToken });
    scans.set(chainId, scan);
  }
  return [...scans.values()];
}

export function getAssetHoldingStatus(
  holdings: IntentHoldings,
  assetId: string
): IntentHoldingStatus {
  const balance = holdings.balances.get(assetId);
  if (balance === undefined || balance === null) return "unknown";
  return balance > 0n ? "funded" : "empty";
}

const isFunded = (holdings: IntentHoldings, option: IntentSourceOption) =>
  getAssetHoldingStatus(holdings, option.assetId) === "funded";

/** Whether any of the options is held: only then is filtering offered. */
export const hasFundedResult = (
  holdings: IntentHoldings,
  options: readonly IntentSourceOption[]
) => options.some((option) => isFunded(holdings, option));

/** Whether a scan of any of the options' networks is still running. */
export const isScanningHoldings = (
  holdings: IntentHoldings,
  options: readonly IntentSourceOption[]
) => options.some((option) => holdings.loadingNetworks.has(option.network.key));

/**
 * The scan finished and found nothing: at least one asset read as zero and
 * none as funded. Assets that could not be read do not count either way.
 */
export const isHoldingsScanEmpty = (
  holdings: IntentHoldings,
  options: readonly IntentSourceOption[]
) =>
  !isScanningHoldings(holdings, options) &&
  !hasFundedResult(holdings, options) &&
  options.some(
    (option) => getAssetHoldingStatus(holdings, option.assetId) === "empty"
  );

/**
 * Options worth listing: held, or not checked (never hide what could not be
 * read). Only assets read as zero are dropped.
 */
export const filterHeldOptions = (
  options: readonly IntentSourceOption[],
  holdings: IntentHoldings
) =>
  options.filter(
    (option) =>
      holdings.failedNetworks.has(option.network.key) ||
      getAssetHoldingStatus(holdings, option.assetId) !== "empty"
  );

/**
 * Networks with at least one held or unchecked asset, each with only those
 * assets and their symbols.
 */
export function filterFundedGroups(
  groups: readonly IntentNetworkGroup[],
  holdings: IntentHoldings
): IntentNetworkGroup[] {
  return groups.flatMap((group) => {
    const options = filterHeldOptions(group.options, holdings);
    return options.length
      ? [{ ...group, options, symbols: getIntentSymbols(options) }]
      : [];
  });
}

/** Symbols of the held assets, in metadata order. */
export const getFundedSymbols = (
  options: readonly IntentSourceOption[],
  holdings: IntentHoldings
) => getIntentSymbols(options.filter((option) => isFunded(holdings, option)));

/** First held asset of a list, else its first asset. */
export const getPreferredOption = (
  options: readonly IntentSourceOption[],
  holdings: IntentHoldings
) => options.find((option) => isFunded(holdings, option)) ?? options[0];

/** The first held asset, in network table order. */
export const pickFirstFundedOption = (
  options: readonly IntentSourceOption[],
  holdings: IntentHoldings
) =>
  groupIntentNetworks(options)
    .flatMap((group) => group.options)
    .find((option) => isFunded(holdings, option));

/** Runs `task` over `items`, at most `limit` at a time; keeps input order. */
export async function mapSettledWithLimit<T, R>(
  items: readonly T[],
  limit: number,
  task: (item: T) => Promise<R>
): Promise<PromiseSettledResult<R>[]> {
  const results: PromiseSettledResult<R>[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next++;
      try {
        results[index] = {
          status: "fulfilled",
          value: await task(items[index]),
        };
      } catch (reason) {
        results[index] = { status: "rejected", reason };
      }
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, worker)
  );
  return results;
}
