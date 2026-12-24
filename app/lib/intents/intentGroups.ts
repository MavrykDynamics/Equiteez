import type { IntentSourceOption } from "./intentCatalog";
import { INTENT_PICKER_NETWORKS, type IntentNetwork } from "./intentNetworks";

/** A source network with the assets offered on it now. */
export type IntentNetworkGroup = {
  network: IntentNetwork;
  /** Asset symbols in metadata order, without duplicates. */
  symbols: string[];
  options: IntentSourceOption[];
};

/** Unique symbols of the options, in their order. */
export const getIntentSymbols = (options: readonly IntentSourceOption[]) => [
  ...new Set(options.map((option) => option.asset.symbol)),
];

/**
 * Groups the source assets by network. Networks follow the picker order
 * (the direct bridge, then the static table, EVM first); assets keep
 * metadata order. Networks without assets are
 * left out: metadata already drops everything unavailable.
 */
export function groupIntentNetworks(
  options: readonly IntentSourceOption[]
): IntentNetworkGroup[] {
  const groups = new Map<string, IntentSourceOption[]>();
  for (const option of options) {
    const group = groups.get(option.network.key) ?? [];
    group.push(option);
    groups.set(option.network.key, group);
  }
  return INTENT_PICKER_NETWORKS.flatMap((network) => {
    const group = groups.get(network.key);
    return group
      ? [{ network, symbols: getIntentSymbols(group), options: group }]
      : [];
  });
}
