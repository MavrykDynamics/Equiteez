import type { IntentSourceOption } from "~/lib/intents/intentCatalog";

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
