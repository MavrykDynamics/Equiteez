import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { IntentsDepositController } from "~/hooks/useIntentsDeposit";
import {
  fixtureCatalog,
  fixtureSolanaOption,
} from "~/lib/intents/intents.fixtures";
import {
  createFakeWalletAdapter,
  fakeIntentWalletsContext,
} from "~/lib/intents/wallets/intentWallet.fixtures";
import { IntentsPickerView } from "./IntentsPickerView";

const walletsContext = vi.hoisted(() => ({ value: null as unknown }));
vi.mock("~/providers/IntentWalletsProvider/IntentWalletsProvider", () => ({
  useIntentWalletsContext: () => walletsContext.value,
}));

walletsContext.value = fakeIntentWalletsContext();

const controller = () =>
  ({
    catalog: {
      status: "ready",
      options: fixtureCatalog.options,
      refetch: vi.fn(),
    },
    selected: fixtureSolanaOption,
    network: fixtureSolanaOption.network,
  }) as unknown as IntentsDepositController;

const render = () =>
  renderToString(
    <IntentsPickerView
      deposit={controller()}
      kind="wallet"
      onClose={vi.fn()}
      onDone={vi.fn()}
    />
  ).replace(/<!-- -->/g, "");

describe("IntentsPickerView", () => {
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
    const html = render();
    expect(html).toContain("Connect a Solana wallet");
    expect(html).toContain("Detected in this browser");
    expect(html).toContain("Phantom");
    expect(html).toContain("Not installed");
    expect(html).toContain("Solflare");
    walletsContext.value = fakeIntentWalletsContext();
  });
});
