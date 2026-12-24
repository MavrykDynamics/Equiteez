import { describe, expect, it } from "vitest";

import {
  fixtureCatalog,
  fixtureNativeOption,
  fixtureOption,
  fixtureSolanaOption,
} from "./intents.fixtures";
import { groupIntentNetworks } from "./intentGroups";
import {
  emptyIntentHoldings,
  filterFundedGroups,
  getAssetHoldingStatus,
  getEvmScanPlan,
  getPreferredOption,
  hasFundedResult,
  isHoldingsScanEmpty,
  isScanningHoldings,
  mapSettledWithLimit,
  pickFirstFundedOption,
  type IntentHoldings,
} from "./intentHoldings";

const { options } = fixtureCatalog;
const evm = options.filter((option) => option.network.family === "evm");
const arbUsdc = options.find((option) => option.network.key === "arb")!;

const holdings = (
  balances: Record<string, bigint | null>,
  overrides: Partial<IntentHoldings> = {}
): IntentHoldings => ({
  ...emptyIntentHoldings,
  balances: new Map(Object.entries(balances)),
  ...overrides,
});

describe("getEvmScanPlan", () => {
  it("groups EVM reads per chain and skips other networks", () => {
    expect(getEvmScanPlan(options)).toEqual([
      {
        chainId: 1,
        networkKey: "eth",
        nativeAssetIds: [fixtureNativeOption.assetId],
        tokens: [],
      },
      {
        chainId: 8453,
        networkKey: "base",
        nativeAssetIds: [],
        tokens: [
          { assetId: fixtureOption.assetId, address: fixtureOption.evmToken },
        ],
      },
      {
        chainId: 42161,
        networkKey: "arb",
        nativeAssetIds: [],
        tokens: [{ assetId: arbUsdc.assetId, address: arbUsdc.evmToken }],
      },
    ]);
  });

  it("skips EVM tokens without an EVM contract", () => {
    const odd = { ...fixtureOption, evmToken: undefined };
    expect(getEvmScanPlan([odd])).toEqual([]);
  });
});

describe("holding status", () => {
  it("tells held, empty and unchecked assets apart", () => {
    const state = holdings({
      [fixtureOption.assetId]: 1n,
      [fixtureNativeOption.assetId]: 0n,
      [arbUsdc.assetId]: null,
    });
    expect(getAssetHoldingStatus(state, fixtureOption.assetId)).toBe("funded");
    expect(getAssetHoldingStatus(state, fixtureNativeOption.assetId)).toBe(
      "empty"
    );
    expect(getAssetHoldingStatus(state, arbUsdc.assetId)).toBe("unknown");
    expect(getAssetHoldingStatus(state, fixtureSolanaOption.assetId)).toBe(
      "unknown"
    );
  });

  it("offers filtering only when something in scope is held", () => {
    const state = holdings({ [fixtureOption.assetId]: 1n });
    expect(hasFundedResult(state, evm)).toBe(true);
    expect(hasFundedResult(state, [fixtureSolanaOption])).toBe(false);
    expect(hasFundedResult(emptyIntentHoldings, evm)).toBe(false);
  });

  it("reports an empty scan only once it finished with a zero read", () => {
    const zero = holdings({ [fixtureNativeOption.assetId]: 0n });
    expect(isHoldingsScanEmpty(zero, evm)).toBe(true);
    expect(isHoldingsScanEmpty(emptyIntentHoldings, evm)).toBe(false);
    const loading = holdings(
      { [fixtureNativeOption.assetId]: 0n },
      { loadingNetworks: new Set(["base"]) }
    );
    expect(isScanningHoldings(loading, evm)).toBe(true);
    expect(isHoldingsScanEmpty(loading, evm)).toBe(false);
    expect(
      isHoldingsScanEmpty(holdings({ [fixtureOption.assetId]: 2n }), evm)
    ).toBe(false);
  });
});

describe("filterFundedGroups", () => {
  const groups = groupIntentNetworks(evm);

  it("drops networks read as empty and keeps held and unchecked ones", () => {
    const state = holdings({
      [fixtureNativeOption.assetId]: 0n,
      [fixtureOption.assetId]: 3n,
      [arbUsdc.assetId]: null,
    });
    expect(
      filterFundedGroups(groups, state).map((group) => group.network.key)
    ).toEqual(["arb", "base"]);
  });

  it("keeps networks whose scan failed", () => {
    const state = holdings(
      { [fixtureNativeOption.assetId]: 0n, [fixtureOption.assetId]: 0n },
      { failedNetworks: new Set(["eth"]) }
    );
    expect(
      filterFundedGroups(groups, state).map((group) => group.network.key)
    ).toEqual(["eth", "arb"]);
  });

  it("recomputes the symbols of a filtered network", () => {
    const near = groupIntentNetworks(options).filter(
      (group) => group.network.key === "near"
    );
    const [nearToken, zec] = near[0].options;
    const [group] = filterFundedGroups(
      near,
      holdings({ [nearToken.assetId]: 0n, [zec.assetId]: 1n })
    );
    expect(group.symbols).toEqual(["ZEC"]);
    expect(group.options).toEqual([zec]);
  });
});

describe("picking a held asset", () => {
  it("picks the first held asset in network table order", () => {
    const state = holdings({
      [fixtureSolanaOption.assetId]: 1n,
      [arbUsdc.assetId]: 1n,
      [fixtureOption.assetId]: 1n,
    });
    expect(pickFirstFundedOption(options, state)).toBe(arbUsdc);
    expect(pickFirstFundedOption(options, emptyIntentHoldings)).toBeUndefined();
  });

  it("prefers a held asset within a network", () => {
    const near = options.filter((option) => option.network.key === "near");
    expect(getPreferredOption(near, holdings({ [near[1].assetId]: 1n }))).toBe(
      near[1]
    );
    expect(getPreferredOption(near, emptyIntentHoldings)).toBe(near[0]);
  });
});

describe("mapSettledWithLimit", () => {
  it("keeps order, settles failures and never exceeds the limit", async () => {
    let running = 0;
    let peak = 0;
    const results = await mapSettledWithLimit([1, 2, 3, 4, 5], 2, async (n) => {
      running += 1;
      peak = Math.max(peak, running);
      await new Promise((resolve) => setTimeout(resolve, 5 - n));
      running -= 1;
      if (n === 3) throw new Error("boom");
      return n * 10;
    });
    expect(peak).toBe(2);
    expect(results.map((result) => result.status)).toEqual([
      "fulfilled",
      "fulfilled",
      "rejected",
      "fulfilled",
      "fulfilled",
    ]);
    expect(results[4]).toEqual({ status: "fulfilled", value: 50 });
  });
});
