import { BigNumber } from "bignumber.js";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { IntentsDepositController } from "~/hooks/useIntentsDeposit";
import {
  fixtureCatalog,
  fixtureOption,
  fixtureSolanaOption,
} from "~/lib/intents/intents.fixtures";
import {
  createFakeWalletAdapter,
  fakeIntentWalletsContext,
} from "~/lib/intents/wallets/intentWallet.fixtures";
import {
  emptyIntentHoldings,
  type IntentHoldings,
} from "~/lib/intents/intentHoldings";
import { IntentsPickerView, type IntentsPickerKind } from "./IntentsPickerView";

const walletsContext = vi.hoisted(() => ({ value: null as unknown }));
vi.mock("~/providers/IntentWalletsProvider/IntentWalletsProvider", () => ({
  useIntentWalletsContext: () => walletsContext.value,
}));
vi.mock("~/providers/EthereumProvider/hooks/useIntentSourceBalance", () => ({
  useIntentSourceBalance: () => ({
    balance: new BigNumber("125.123456"),
    status: "ready",
  }),
}));

walletsContext.value = fakeIntentWalletsContext();

const controller = (
  selected = fixtureOption,
  holdings: IntentHoldings = emptyIntentHoldings
) =>
  ({
    holdings,
    walletAddress: "0x1111111111111111111111111111111111111111",
    catalog: {
      status: "ready",
      options: fixtureCatalog.options,
      refetch: vi.fn(),
    },
    selected,
    network: selected.network,
    // The sending wallet for EVM assets in these tests; none for Solana.
    sourceWallet:
      selected.network.family === "evm"
        ? "0x1111111111111111111111111111111111111111"
        : undefined,
    selectAsset: vi.fn(),
  }) as unknown as IntentsDepositController;

const render = (
  kind: IntentsPickerKind,
  selected = fixtureOption,
  holdings?: IntentHoldings
) =>
  renderToString(
    <IntentsPickerView
      deposit={controller(selected, holdings)}
      kind={kind}
      onClose={vi.fn()}
      onDone={vi.fn()}
    />
  ).replace(/<!-- -->/g, "");

describe("IntentsPickerView", () => {
  it("lists EVM and other networks with their assets", () => {
    const html = render("network");
    expect(html).toContain("Select network");
    expect(html).toContain("Search network");
    expect(html).toContain("EVM networks");
    expect(html).toContain("Other networks");
    for (const name of [
      "Ethereum",
      "Base",
      "Solana",
      "NEAR",
      "Aptos",
      "Bitcoin",
    ])
      expect(html).toContain(name);
    expect(html).toContain("NEAR, ZEC");
    expect(html).toMatch(/aria-selected="true"[^>]*>.*Base/s);
  });

  it("lists the network's wallets, installed first", () => {
    const adapter = createFakeWalletAdapter("solana", {
      address: "EKpQ",
      walletName: "Phantom",
    });
    adapter.getWallets = () => [
      { id: "phantom", name: "Phantom", isInstalled: true },
      {
        id: "solflare",
        name: "Solflare",
        isInstalled: false,
        installUrl: "https://solflare.com",
      },
    ];
    walletsContext.value = fakeIntentWalletsContext({}, { solana: adapter });
    const html = render("wallet", fixtureSolanaOption);
    expect(html).toContain("Connect a Solana wallet");
    expect(html).toContain("Detected in this browser");
    expect(html).toContain("Phantom");
    expect(html).toContain("Not installed");
    expect(html).toContain("Solflare");
    walletsContext.value = fakeIntentWalletsContext();
  });

  it("shows balances of the sending wallet only", () => {
    expect(render("token")).toContain("125.1234");
    const solana = render("token", fixtureSolanaOption);
    expect(solana).toContain("On Solana");
    expect(solana).toContain("SOL");
    expect(solana).not.toContain("125.1234");
  });

  describe("with wallet holdings", () => {
    const eth = fixtureCatalog.options.find(
      (option) => option.network.key === "eth"
    )!;
    const arb = fixtureCatalog.options.filter(
      (option) => option.network.key === "arb"
    );
    // USDC on Base held, ETH and Arbitrum assets empty.
    const holdings = (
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
    const networkNames = (html: string) =>
      ["Ethereum", "Arbitrum One", "Base"].filter((name) =>
        html.includes(`>${name}<`)
      );

    it("lists only EVM networks with a balance, and every other network", () => {
      const html = render("network", fixtureOption, holdings());
      expect(html).toContain("EVM networks with balance in 0x1111…1111");
      expect(networkNames(html)).toEqual(["Base"]);
      for (const name of ["Solana", "NEAR", "Aptos", "Bitcoin"])
        expect(html).toContain(name);
      expect(html).toContain("Show all networks");
    });

    it("keeps networks it could not read", () => {
      const html = render(
        "network",
        fixtureOption,
        holdings({ failedNetworks: new Set(["eth"]) })
      );
      expect(networkNames(html)).toEqual(["Ethereum", "Base"]);
    });

    it("shows everything while balances load or when nothing is held", () => {
      const loading = render("network", fixtureOption, {
        ...emptyIntentHoldings,
        loadingNetworks: new Set(["eth", "arb", "base"]),
      });
      expect(loading).toContain("Checking your balances…");
      expect(networkNames(loading)).toEqual([
        "Ethereum",
        "Arbitrum One",
        "Base",
      ]);
      expect(loading).not.toContain("Show all networks");

      const empty = render(
        "network",
        fixtureOption,
        holdings({
          balances: new Map([
            [fixtureOption.assetId, 0n],
            [eth.assetId, 0n],
          ]),
        })
      );
      expect(empty).toContain("No supported assets found in 0x1111…1111");
      expect(networkNames(empty)).toEqual(["Ethereum", "Arbitrum One", "Base"]);
    });

    it("lists only held tokens of a scanned network wallet", () => {
      const near = fixtureCatalog.options.filter(
        (option) => option.network.key === "near"
      );
      const [nearToken, zec] = near;
      const html = render("token", nearToken, {
        ...emptyIntentHoldings,
        balances: new Map([
          [nearToken.assetId, 1n],
          [zec.assetId, 0n],
        ]),
      });
      expect(html).toContain("With balance on NEAR");
      expect(html).toContain("Show all tokens");
      expect(html).toContain(">NEAR<");
      expect(html).not.toContain(">ZEC<");
      // A non-EVM network row shows what its wallet holds.
      const networks = render("network", nearToken, {
        ...emptyIntentHoldings,
        balances: new Map([
          [nearToken.assetId, 0n],
          [zec.assetId, 3n],
        ]),
      });
      expect(networks).toContain("ZEC");
      expect(networks).not.toContain("NEAR, ZEC");
    });
  });
});
