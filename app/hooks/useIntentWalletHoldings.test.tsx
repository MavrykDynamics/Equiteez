// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  fixtureCatalog,
  fixtureNativeOption,
  fixtureOption,
  fixtureSolanaOption,
  fixtureSolanaRefund,
} from "~/lib/intents/intents.fixtures";
import type { IntentHoldings } from "~/lib/intents/intentHoldings";
import type {
  IntentWalletAccount,
  IntentWalletFamily,
} from "~/lib/intents/wallets";
import {
  createFakeWalletAdapter,
  fakeIntentWalletsContext,
} from "~/lib/intents/wallets/intentWallet.fixtures";
import type { IntentWalletsContext } from "~/providers/IntentWalletsProvider/IntentWalletsProvider";
import { useIntentWalletHoldings } from "./useIntentWalletHoldings";

const owner = "0x1111111111111111111111111111111111111111";
const arbUsdc = fixtureCatalog.options.find(
  (option) => option.network.key === "arb"
)!;

const mocks = vi.hoisted(() => ({
  multicall: vi.fn(),
  getBalance: vi.fn(),
  wallets: null as unknown as IntentWalletsContext,
}));
vi.mock("wagmi", () => ({
  useConfig: () => ({ chains: [{ id: 1 }, { id: 8453 }, { id: 42161 }] }),
}));
vi.mock("wagmi/actions", () => ({
  multicall: mocks.multicall,
  getBalance: mocks.getBalance,
}));
vi.mock("~/providers/IntentWalletsProvider/IntentWalletsProvider", () => ({
  useIntentWalletsContext: () => mocks.wallets,
}));

let root: Root;
let queryClient: QueryClient;
let result: IntentHoldings;

function Harness({
  evmOwner,
  nativeAccounts = {},
  enabled = true,
}: {
  evmOwner: string | null;
  nativeAccounts?: Partial<Record<IntentWalletFamily, IntentWalletAccount>>;
  enabled?: boolean;
}) {
  result = useIntentWalletHoldings({
    options: fixtureCatalog.options,
    evmOwner,
    nativeAccounts,
    enabled,
  });
  return null;
}

const render = async (props: Parameters<typeof Harness>[0]) => {
  await act(async () =>
    root.render(
      <QueryClientProvider client={queryClient}>
        <Harness {...props} />
      </QueryClientProvider>
    )
  );
  // Let the scans settle.
  for (let i = 0; i < 5; i += 1)
    await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
};

const balanceOf = (chainId: number) => (chainId === 8453 ? 25_000_000n : 0n);

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  mocks.wallets = fakeIntentWalletsContext();
  mocks.multicall.mockReset();
  mocks.getBalance.mockReset();
  mocks.multicall.mockImplementation(async (_config, { chainId, contracts }) =>
    contracts.map(() => ({ status: "success", result: balanceOf(chainId) }))
  );
  mocks.getBalance.mockImplementation(async () => ({ value: 0n }));
  root = createRoot(document.createElement("div"));
});
afterEach(async () => {
  await act(async () => root.unmount());
  queryClient.clear();
  vi.unstubAllGlobals();
});

describe("useIntentWalletHoldings", () => {
  it("reads every EVM chain once and seeds the per-asset balance cache", async () => {
    await render({ evmOwner: owner });
    // Base and Arbitrum have tokens; Ethereum has only its native asset.
    expect(mocks.multicall).toHaveBeenCalledTimes(2);
    expect(mocks.getBalance).toHaveBeenCalledTimes(1);
    expect(mocks.getBalance.mock.calls[0][1]).toEqual({
      chainId: 1,
      address: owner,
    });
    expect(result.balances.get(fixtureOption.assetId)).toBe(25_000_000n);
    expect(result.balances.get(arbUsdc.assetId)).toBe(0n);
    expect(result.balances.get(fixtureNativeOption.assetId)).toBe(0n);
    expect(result.balances.has(fixtureSolanaOption.assetId)).toBe(false);
    expect(result.loadingNetworks.size).toBe(0);
    expect(
      queryClient.getQueryData([
        "intents",
        "balance",
        fixtureOption.assetId,
        owner,
      ])
    ).toBe("25000000");
  });

  it("reports a chain as failed when none of its reads succeed", async () => {
    mocks.multicall.mockImplementation(async (_config, { chainId }) => {
      if (chainId === 42161) throw new Error("rpc down");
      return [{ status: "failure", error: new Error("revert") }];
    });
    await render({ evmOwner: owner });
    expect(result.loadingNetworks).toEqual(new Set(["base", "arb"]));
    // A failed scan is retried once (after ~1s) before it counts as failed.
    await act(async () => new Promise((resolve) => setTimeout(resolve, 1_200)));
    expect(result.loadingNetworks.size).toBe(0);
    // Base: its only token read failed; Arbitrum: the multicall threw.
    expect(result.balances.has(fixtureOption.assetId)).toBe(false);
    expect(result.failedNetworks).toEqual(new Set(["base", "arb"]));
    expect(result.balances.get(fixtureNativeOption.assetId)).toBe(0n);
  });

  it("does nothing without a wallet or while disabled", async () => {
    await render({ evmOwner: null });
    await render({ evmOwner: owner, enabled: false });
    expect(mocks.multicall).not.toHaveBeenCalled();
    expect(result.balances.size).toBe(0);
  });

  it("scans a connected non-EVM wallet through its adapter", async () => {
    const solana = createFakeWalletAdapter("solana", {
      address: fixtureSolanaRefund,
      balance: 7n,
    });
    const getBalance = vi.spyOn(solana, "getBalance");
    mocks.wallets = fakeIntentWalletsContext({}, { solana });
    await render({
      evmOwner: null,
      nativeAccounts: {
        solana: {
          walletId: "fake",
          walletName: "Phantom",
          address: fixtureSolanaRefund,
        },
      },
    });
    expect(getBalance).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "native", symbol: "SOL" }),
      fixtureSolanaRefund
    );
    expect(result.balances.get(fixtureSolanaOption.assetId)).toBe(7n);
    expect(
      queryClient.getQueryData([
        "intents",
        "balance",
        fixtureSolanaOption.assetId,
        fixtureSolanaRefund,
      ])
    ).toBe("7");
  });

  it("ignores a non-EVM account that is not an address on its network", async () => {
    const solana = createFakeWalletAdapter("solana", { address: owner });
    const getBalance = vi.spyOn(solana, "getBalance");
    mocks.wallets = fakeIntentWalletsContext({}, { solana });
    await render({
      evmOwner: null,
      nativeAccounts: {
        solana: { walletId: "fake", walletName: "Phantom", address: owner },
      },
    });
    expect(getBalance).not.toHaveBeenCalled();
  });
});
