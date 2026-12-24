import { useMemo } from "react";
import {
  useQueries,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { erc20Abi, type Address } from "viem";
import { useConfig } from "wagmi";
import { getBalance, multicall } from "wagmi/actions";

import {
  getIntentWalletAsset,
  type IntentSourceOption,
} from "~/lib/intents/intentCatalog";
import {
  emptyIntentHoldings,
  getEvmScanPlan,
  mapSettledWithLimit,
  type IntentEvmScan,
  type IntentHoldings,
} from "~/lib/intents/intentHoldings";
import { getRefundAddressError } from "~/lib/intents/intentNetworks";
import type {
  IntentWalletAccount,
  IntentWalletFamily,
} from "~/lib/intents/wallets";
import { useIntentWalletsContext } from "~/providers/IntentWalletsProvider/IntentWalletsProvider";

/** Scanned balances: `assetId` → base units, `null` when the read failed. */
type ScanResult = Record<string, string | null>;

/** Public RPCs rate-limit: a few balance reads at a time per network. */
const NATIVE_SCAN_CONCURRENCY = 4;
const SCAN_STALE_MS = 30_000;

type Params = {
  options: readonly IntentSourceOption[];
  /** Connected EVM wallet, lower-cased (as `useIntentsDeposit` sends from). */
  evmOwner: string | null;
  /** Connected Solana, NEAR, Aptos and Bitcoin wallets. */
  nativeAccounts: Partial<Record<IntentWalletFamily, IntentWalletAccount>>;
  /** Scan only while Deposit Funds is open and the catalog is available. */
  enabled: boolean;
};

/**
 * Gives the per-asset balance query (`useIntentSourceBalance`) the scanned
 * value, so the token picker and amount field show it without a new read.
 * A value read after the scan started is never replaced.
 */
function seedSourceBalances(
  queryClient: QueryClient,
  result: ScanResult,
  owner: string,
  startedAt: number
) {
  for (const [assetId, raw] of Object.entries(result)) {
    if (raw === null) continue;
    const key = ["intents", "balance", assetId, owner];
    const state = queryClient.getQueryState(key);
    if (!state || state.dataUpdatedAt < startedAt)
      queryClient.setQueryData(key, raw);
  }
}

async function scanEvmChain(
  config: ReturnType<typeof useConfig>,
  scan: IntentEvmScan,
  owner: Address
): Promise<ScanResult> {
  const result: ScanResult = {};
  let failures = 0;
  const [tokens, native] = await Promise.allSettled([
    scan.tokens.length
      ? multicall(config, {
          chainId: scan.chainId,
          allowFailure: true,
          contracts: scan.tokens.map((token) => ({
            address: token.address,
            abi: erc20Abi,
            functionName: "balanceOf" as const,
            args: [owner] as const,
          })),
        })
      : Promise.resolve([]),
    scan.nativeAssetIds.length
      ? getBalance(config, { chainId: scan.chainId, address: owner })
      : Promise.resolve(null),
  ]);

  scan.tokens.forEach((token, index) => {
    const read = tokens.status === "fulfilled" ? tokens.value[index] : null;
    const isRead = read?.status === "success";
    if (!isRead) failures += 1;
    result[token.assetId] = isRead ? (read.result as bigint).toString() : null;
  });
  for (const assetId of scan.nativeAssetIds) {
    const isRead = native.status === "fulfilled" && native.value;
    if (!isRead) failures += 1;
    result[assetId] = isRead ? native.value!.value.toString() : null;
  }

  // Nothing could be read on this chain: report it as failed.
  if (failures === scan.tokens.length + scan.nativeAssetIds.length)
    throw new Error(`Balances on chain ${scan.chainId} could not be read.`);
  return result;
}

/**
 * Balances of every 1Click source asset in the connected wallets: all EVM
 * chains at once for the wagmi wallet (one multicall and one native read per
 * chain), and each connected Solana, NEAR, Aptos or Bitcoin wallet through its
 * adapter. Reads go to the networks, so any wallet (MetaMask, Rabby,
 * WalletConnect, …) works the same.
 */
export function useIntentWalletHoldings({
  options,
  evmOwner,
  nativeAccounts,
  enabled,
}: Params): IntentHoldings {
  const config = useConfig();
  const queryClient = useQueryClient();
  const wallets = useIntentWalletsContext();
  const configuredChains = config.chains;

  const evmScans = useMemo(
    () =>
      getEvmScanPlan(options).filter((scan) =>
        configuredChains.some((chain) => chain.id === scan.chainId)
      ),
    [configuredChains, options]
  );

  // One scan per connected non-EVM wallet, over its network's assets.
  const nativeScans = useMemo(
    () =>
      (
        Object.entries(nativeAccounts) as [
          IntentWalletFamily,
          IntentWalletAccount | undefined,
        ][]
      ).flatMap(([family, account]) => {
        if (!account || !wallets.isSupported(family)) return [];
        const familyOptions = options.filter(
          (option) =>
            option.network.family === family &&
            // The account must be an address on that network.
            !getRefundAddressError(option.network, account.address)
        );
        return familyOptions.length
          ? [{ family, address: account.address, options: familyOptions }]
          : [];
      }),
    [nativeAccounts, options, wallets]
  );

  const evmQueries = useQueries({
    queries: evmScans.map((scan) => ({
      queryKey: [
        "intents",
        "holdings",
        "evm",
        scan.chainId,
        evmOwner,
        [...scan.nativeAssetIds, ...scan.tokens.map((token) => token.assetId)]
          .sort()
          .join(","),
      ],
      enabled: enabled && Boolean(evmOwner),
      staleTime: SCAN_STALE_MS,
      refetchOnWindowFocus: false,
      retry: 1,
      queryFn: async () => {
        if (!evmOwner) throw new Error("The EVM wallet is not connected.");
        const startedAt = Date.now();
        const result = await scanEvmChain(config, scan, evmOwner as Address);
        seedSourceBalances(queryClient, result, evmOwner, startedAt);
        return result;
      },
    })),
  });

  const nativeQueries = useQueries({
    queries: nativeScans.map((scan) => ({
      queryKey: [
        "intents",
        "holdings",
        scan.family,
        scan.address,
        scan.options
          .map((option) => option.assetId)
          .sort()
          .join(","),
      ],
      enabled,
      staleTime: SCAN_STALE_MS,
      refetchOnWindowFocus: false,
      retry: 1,
      queryFn: async () => {
        const startedAt = Date.now();
        const adapter = await wallets.getAdapter(scan.family);
        const reads = await mapSettledWithLimit(
          scan.options,
          NATIVE_SCAN_CONCURRENCY,
          (option) =>
            adapter.getBalance(getIntentWalletAsset(option), scan.address)
        );
        if (reads.every((read) => read.status === "rejected"))
          throw new Error(`Balances on ${scan.family} could not be read.`);
        const result: ScanResult = {};
        scan.options.forEach((option, index) => {
          const read = reads[index];
          result[option.assetId] =
            read.status === "fulfilled" ? read.value.toString() : null;
        });
        seedSourceBalances(queryClient, result, scan.address, startedAt);
        return result;
      },
    })),
  });

  const isEvmEnabled = enabled && Boolean(evmOwner);
  // The query arrays are new on every render: memoize on what they hold.
  const signature = [...evmQueries, ...nativeQueries]
    .map((query) => `${query.status}:${query.dataUpdatedAt}`)
    .join();

  return useMemo<IntentHoldings>(() => {
    if (!enabled) return emptyIntentHoldings;
    const balances = new Map<string, bigint | null>();
    const loadingNetworks = new Set<string>();
    const failedNetworks = new Set<string>();
    const collect = (
      networkKeys: string[],
      query: { status: string; data: ScanResult | undefined } | undefined
    ) => {
      if (!query) return;
      if (query.status === "pending")
        networkKeys.forEach((key) => loadingNetworks.add(key));
      if (query.status === "error")
        networkKeys.forEach((key) => failedNetworks.add(key));
      for (const [assetId, raw] of Object.entries(query.data ?? {}))
        balances.set(assetId, raw === null ? null : BigInt(raw));
    };
    if (isEvmEnabled)
      evmScans.forEach((scan, index) =>
        collect([scan.networkKey], evmQueries[index])
      );
    nativeScans.forEach((scan, index) =>
      collect(
        [...new Set(scan.options.map((option) => option.network.key))],
        nativeQueries[index]
      )
    );
    return { balances, loadingNetworks, failedNetworks };
    // `signature` stands for the query states and data read here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, isEvmEnabled, evmScans, nativeScans, signature]);
}
