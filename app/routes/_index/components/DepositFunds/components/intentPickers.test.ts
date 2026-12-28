import { BigNumber } from "bignumber.js";
import { describe, expect, it } from "vitest";

import {
  fixtureCatalog,
  fixtureNativeOption,
  fixtureOption,
  fixtureSolanaOption,
} from "~/lib/intents/intents.fixtures";
import { groupIntentNetworks } from "~/lib/intents/intentGroups";
import {
  emptyIntentHoldings,
  type IntentHoldings,
} from "~/lib/intents/intentHoldings";
import { INTENT_BRIDGE_OPTION } from "~/lib/intents/intentBridge";
import {
  formatTokenBalance,
  getIntentTokenListing,
  getIntentTokenSubtitle,
  getIntentTokenTitle,
  groupIntentCoins,
} from "./intentPickers";

describe("groupIntentCoins", () => {
  it("lists each coin once with the networks it can be sent on", () => {
    const coins = groupIntentCoins([
      INTENT_BRIDGE_OPTION,
      ...fixtureCatalog.options,
    ]);
    const symbols = coins.map((coin) => coin.symbol);
    expect(new Set(symbols).size).toBe(symbols.length);
    const usdc = coins.find((coin) => coin.symbol === "USDC")!;
    expect(usdc.networkCount).toBe(
      new Set(usdc.options.map((option) => option.network.key)).size
    );
    expect(usdc.options).toContain(fixtureOption);
  });

  it("leaves out the direct bridge, which has no deposit address", () => {
    expect(groupIntentCoins([INTENT_BRIDGE_OPTION])).toEqual([]);
  });
});

describe("formatTokenBalance", () => {
  it.each([
    ["15500", "15,500.00"],
    ["0.12349", "0.1234"],
    ["0", "0.00"],
  ])("shows %s as %s, never rounded up", (value, text) => {
    expect(formatTokenBalance(new BigNumber(value))).toBe(text);
  });
});

describe("groupIntentNetworks", () => {
  it("groups assets by network in the static table order, EVM first", () => {
    const groups = groupIntentNetworks(fixtureCatalog.options);
    expect(groups.map((group) => group.network.key)).toEqual([
      "eth",
      "arb",
      "base",
      "sol",
      "near",
      "aptos",
      "btc",
    ]);
    const near = groups.find((group) => group.network.key === "near")!;
    expect(near.symbols).toEqual(["NEAR", "ZEC"]);
    expect(near.options).toHaveLength(2);
  });

  it("leaves out networks without assets", () => {
    const groups = groupIntentNetworks([fixtureSolanaOption]);
    expect(groups).toHaveLength(1);
    expect(groups[0].network.name).toBe("Solana");
  });
});

describe("token labels", () => {
  it("tells duplicate symbols on one network apart by contract", () => {
    const twin = {
      ...fixtureOption,
      assetId: "nep141:base-other.omft.near",
      asset: {
        ...fixtureOption.asset,
        assetId: "nep141:base-other.omft.near",
        contractAddress: "0x9999999999999999999999999999999999999999",
      },
    };
    expect(getIntentTokenTitle(fixtureOption, [fixtureOption])).toBe("USDC");
    expect(getIntentTokenTitle(twin, [fixtureOption, twin])).toBe(
      "USDC (0x9999…9999)"
    );
  });

  it("marks native assets", () => {
    expect(getIntentTokenSubtitle(fixtureNativeOption)).toBe(
      "Ethereum · native"
    );
    expect(getIntentTokenSubtitle(fixtureOption)).toBe("Base");
  });
});

describe("getIntentTokenListing", () => {
  const { options } = fixtureCatalog;
  const byNetwork = (key: string) =>
    options.filter((option) => option.network.key === key);
  const [eth] = byNetwork("eth");
  const arb = byNetwork("arb");
  const [nearToken, zec] = byNetwork("near");
  const keys = (listed: readonly { assetId: string }[]) =>
    listed.map((option) => option.assetId);
  // USDC on Base held, ETH and Arbitrum assets empty.
  const evmHoldings = (
    overrides: Partial<IntentHoldings> = {}
  ): IntentHoldings => ({
    ...emptyIntentHoldings,
    balances: new Map<string, bigint | null>([
      [fixtureOption.assetId, 5_000_000n],
      [eth.assetId, 0n],
      ...arb.map((option) => [option.assetId, 0n] as [string, bigint]),
    ]),
    ...overrides,
  });

  it("lists every token while nothing is known", () => {
    const listing = getIntentTokenListing(options, emptyIntentHoldings, false);
    expect(keys(listing.options)).toEqual(
      keys(groupIntentNetworks(options).flatMap((group) => group.options))
    );
    expect(listing.canFilter).toBe(false);
  });

  it("lists only held EVM tokens, and every token of other networks", () => {
    const listing = getIntentTokenListing(options, evmHoldings(), false);
    const evm = listing.options.filter(
      (option) => option.network.family === "evm"
    );
    expect(keys(evm)).toEqual([fixtureOption.assetId]);
    expect(
      listing.options.filter((option) => option.network.family !== "evm")
    ).toHaveLength(
      options.filter((option) => option.network.family !== "evm").length
    );
    expect(listing.canFilter).toBe(true);
  });

  it("keeps networks it could not read", () => {
    const listing = getIntentTokenListing(
      options,
      evmHoldings({ failedNetworks: new Set(["eth"]) }),
      false
    );
    expect(keys(listing.options)).toContain(eth.assetId);
    expect(keys(listing.options)).not.toContain(arb[0].assetId);
  });

  it("shows everything on request", () => {
    const listing = getIntentTokenListing(options, evmHoldings(), true);
    expect(listing.options).toHaveLength(options.length);
    expect(listing.canFilter).toBe(true);
  });

  it("reports a running scan and an empty EVM wallet", () => {
    expect(
      getIntentTokenListing(
        options,
        { ...emptyIntentHoldings, loadingNetworks: new Set(["eth"]) },
        false
      ).isScanning
    ).toBe(true);
    const empty = getIntentTokenListing(
      options,
      evmHoldings({
        balances: new Map([
          [fixtureOption.assetId, 0n],
          [eth.assetId, 0n],
        ]),
      }),
      false
    );
    expect(empty.isEvmScanEmpty).toBe(true);
    expect(empty.canFilter).toBe(false);
    expect(empty.options).toHaveLength(options.length);
  });

  it("lists only held tokens of a scanned non-EVM wallet", () => {
    const listing = getIntentTokenListing(
      options,
      {
        ...emptyIntentHoldings,
        balances: new Map([
          [nearToken.assetId, 1n],
          [zec.assetId, 0n],
        ]),
      },
      false
    );
    expect(keys(listing.options)).toContain(nearToken.assetId);
    expect(keys(listing.options)).not.toContain(zec.assetId);
    // EVM tokens stay listed: that wallet was not scanned.
    expect(keys(listing.options)).toContain(eth.assetId);
    expect(listing.canFilter).toBe(true);
  });
});
