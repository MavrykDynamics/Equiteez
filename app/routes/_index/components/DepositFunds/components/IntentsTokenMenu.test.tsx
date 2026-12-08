import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { IntentsDepositController } from "~/hooks/useIntentsDeposit";
import { fixtureCatalog, fixtureOption } from "~/lib/intents/intents.fixtures";
import {
  emptyIntentHoldings,
  type IntentHoldings,
} from "~/lib/intents/intentHoldings";
import { IntentsTokenMenu } from "./IntentsTokenMenu";

vi.mock("~/lib/atoms/RIcon", () => ({ RIcon: () => null }));

const wallet = "0x1111111111111111111111111111111111111111";
const byNetwork = (key: string) =>
  fixtureCatalog.options.filter((option) => option.network.key === key);
const [eth] = byNetwork("eth");
const arb = byNetwork("arb");

const render = (holdings: IntentHoldings = emptyIntentHoldings) =>
  renderToString(
    <IntentsTokenMenu
      deposit={
        {
          catalog: {
            status: "ready",
            options: fixtureCatalog.options,
            refetch: vi.fn(),
          },
          selected: fixtureOption,
          holdings,
          walletAddress: wallet,
          selectAsset: vi.fn(),
        } as unknown as IntentsDepositController
      }
      onDone={vi.fn()}
    />
  ).replace(/<!-- -->/g, "");

/** Network names shown as row subtitles. */
const networks = (html: string) =>
  [
    "Ethereum",
    "Arbitrum One",
    "Base",
    "Solana",
    "NEAR",
    "Aptos",
    "Bitcoin",
  ].filter((name) => new RegExp(`>${name}( · native)?<`).test(html));

describe("IntentsTokenMenu", () => {
  it("lists tokens of every network with symbol chips", () => {
    const html = render();
    expect(html).toContain("Search token or network");
    expect(html).toContain(">All<");
    expect(html).toContain(">USDC<");
    expect(networks(html)).toEqual([
      "Ethereum",
      "Arbitrum One",
      "Base",
      "Solana",
      "NEAR",
      "Aptos",
      "Bitcoin",
    ]);
    expect(html).toMatch(/aria-selected="true"[^>]*>.*USDC/s);
    expect(html).not.toContain("Show all tokens");
  });

  it("lists only held EVM tokens with their balance, and other networks", () => {
    const html = render({
      ...emptyIntentHoldings,
      balances: new Map<string, bigint | null>([
        [fixtureOption.assetId, 5_000_000n],
        [eth.assetId, 0n],
        ...arb.map((option) => [option.assetId, 0n] as [string, bigint]),
      ]),
    });
    expect(networks(html)).toEqual([
      "Base",
      "Solana",
      "NEAR",
      "Aptos",
      "Bitcoin",
    ]);
    expect(html).toContain(">5<");
    expect(html).toContain("Show all tokens");
  });

  it("says when balances load or the wallet holds nothing", () => {
    expect(
      render({ ...emptyIntentHoldings, loadingNetworks: new Set(["eth"]) })
    ).toContain("Checking your balances…");
    const empty = render({
      ...emptyIntentHoldings,
      balances: new Map([
        [fixtureOption.assetId, 0n],
        [eth.assetId, 0n],
      ]),
    });
    expect(empty).toContain("No supported assets found in 0x1111…1111");
    expect(networks(empty)).toContain("Base");
  });
});
