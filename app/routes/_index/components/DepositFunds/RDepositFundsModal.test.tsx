// @vitest-environment jsdom
import { MemoryRouter } from "react-router-dom";
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  fixtureCatalog,
  fixtureOption,
  fixtureSolanaOption,
} from "~/lib/intents/intents.fixtures";
import type { IntentsSourcePick } from "./components/IntentsCoinNetworkFields";
import type { IntentsPickerKind } from "./components/IntentsPickerView";
import type { IntentsFormStep } from "./components/IntentsView";
import { RDepositFundsModal } from "./RDepositFundsModal";

const mocks = vi.hoisted(() => ({
  holdDeposit: vi.fn(),
  releaseDeposit: vi.fn(),
  resetEthereumError: vi.fn(),
  resetIntents: vi.fn(),
  cancelReview: vi.fn(),
  resumeIntent: vi.fn(() => false),
  selectAsset: vi.fn(),
  options: [] as object[],
  intentsReview: { phase: "form" } as {
    phase: string;
    localId?: string;
    option?: object;
  },
  fundingState: "broadcast",
  closeBridgeReview: vi.fn(),
  setAmount: vi.fn(),
  showDepositAddress: vi.fn(),
  isWalletSend: false,
  isWalletConnected: true,
  isPhone: false,
  connectWallet: vi.fn(),
  signOut: vi.fn(),
  userAddress: "mv1test" as string | null,
  depositWallet: vi.fn(),
  bridge: {
    review: null as object | null,
    view: null as "review" | "tracking" | null,
    state: null as {
      operationId?: string;
      isBusy: boolean;
      error: string | null;
    } | null,
  },
}));

vi.mock("~/hooks/useIntentsDeposit", () => ({
  useIntentsDeposit: ({ ethereumWallet }: { ethereumWallet: object }) => {
    mocks.depositWallet(ethereumWallet);
    return {
      amount: "5000",
      setAmount: mocks.setAmount,
      selectAsset: mocks.selectAsset,
      showDepositAddress: mocks.showDepositAddress,
      isWalletSend: mocks.isWalletSend,
      slippageBps: 100,
      resetForm: mocks.resetIntents,
      review: mocks.intentsReview,
      resumeActive: mocks.resumeIntent,
      activeRecord:
        mocks.intentsReview.phase === "tracking"
          ? {
              localId: mocks.intentsReview.localId,
              fundingState: mocks.fundingState,
            }
          : undefined,
      catalog: { settlement: undefined, options: mocks.options },
      hasFundingStarted: mocks.intentsReview.phase === "tracking",
      cancelReview: mocks.cancelReview,
      bridgeReview: mocks.bridge.review,
      bridgeView: mocks.bridge.view,
      bridgeState: mocks.bridge.state,
      isBridgeBusy: Boolean(mocks.bridge.state?.isBusy),
      bridgeEstimate: { fee: null, symbol: "ETH" },
      closeBridgeReview: mocks.closeBridgeReview,
    };
  },
}));
vi.mock("./components/IntentsConnectView", () => ({
  IntentsConnectView: ({
    onClose,
    onConnected,
  }: {
    onClose: () => void;
    onConnected: () => void;
  }) => (
    <>
      <p>Connect a wallet</p>
      <button onClick={onClose}>Close wallets</button>
      <button onClick={onConnected}>Wallet connected</button>
    </>
  ),
}));
vi.mock("~/hooks/useIsMobileViewport", () => ({
  useIsMobileViewport: () => mocks.isPhone,
}));
vi.mock("./components/IntentsBridgeReviewView", () => ({
  IntentsBridgeReviewView: ({ onBack }: { onBack: () => void }) => (
    <button onClick={onBack}>Bridge review</button>
  ),
}));
vi.mock("./components/IntentsBridgeStatusView", () => ({
  IntentsBridgeStatusView: () => <p>Bridge status</p>,
}));
vi.mock("./components/IntentsView", () => ({
  IntentsView: ({
    step,
    coin,
    isTokenPicked,
    onConnectWallet,
    onSendExternal,
    onOpenPicker,
  }: {
    step: IntentsFormStep;
    coin: string | null;
    isTokenPicked: boolean;
    onConnectWallet: () => void;
    onSendExternal: () => void;
    onOpenPicker: (kind: IntentsPickerKind) => void;
  }) => (
    <>
      <p>Intents {step}</p>
      <p>{`Coin ${coin}, network ${isTokenPicked ? "picked" : "open"}`}</p>
      <button onClick={onConnectWallet}>Connect wallet</button>
      <button onClick={onSendExternal}>Send external</button>
      <button onClick={() => onOpenPicker("wallet")}>Open wallet</button>
    </>
  ),
}));
vi.mock("./components/IntentsPickerView", () => ({
  IntentsPickerView: ({
    kind,
    onDone,
  }: {
    kind: IntentsPickerKind;
    onDone: () => void;
  }) => <button onClick={onDone}>Picker {kind}</button>,
}));
vi.mock("./components/IntentsQuoteView", () => ({
  IntentsQuoteView: ({ sourcePick }: { sourcePick: IntentsSourcePick }) => (
    <>
      <p>Intents review</p>
      {["USDC", "ETH", "SOL"].map((symbol) => (
        <button key={symbol} onClick={() => sourcePick.onCoinChange(symbol)}>
          Coin {symbol}
        </button>
      ))}
      {sourcePick.options.map(({ assetId }) => (
        <button
          key={assetId}
          onClick={() => sourcePick.onNetworkChange(assetId)}
        >
          {assetId}
        </button>
      ))}
    </>
  ),
}));
vi.mock("./components/IntentsStatusView", () => ({
  IntentsStatusView: () => <p>Intents status</p>,
}));
vi.mock("./components/IntentsSubmittedView", () => ({
  IntentsSubmittedView: ({ onViewDetails }: { onViewDetails: () => void }) => (
    <button onClick={onViewDetails}>Deposit Submitted</button>
  ),
}));
vi.mock("./components/ReceiveView", () => ({
  ReceiveView: () => <p>Receive view</p>,
}));
vi.mock("~/providers/TransactionsProvider/TransactionWidgetProvider", () => ({
  useTransactionWidget: () => ({ holdDeposit: mocks.holdDeposit, models: [] }),
}));
vi.mock("wagmi", () => ({
  useAccount: () => ({ connector: undefined }),
  useConfig: () => ({ chains: [] }),
}));
vi.mock("~/providers/UserProvider/user.provider", () => ({
  useUserContext: () => ({ userAddress: mocks.userAddress }),
}));
vi.mock("~/templates/ConnectWalletModal/connectWalletModal.context", () => ({
  useConnectWallet: () => vi.fn(),
}));
vi.mock("~/providers/EthereumProvider/ethereum.provider", () => ({
  useEthereumContext: () => ({
    userAddress: mocks.isWalletConnected ? "0x1" : null,
    isConnected: mocks.isWalletConnected,
    connect: mocks.connectWallet,
    signOut: mocks.signOut,
    resetError: mocks.resetEthereumError,
  }),
}));
vi.mock("~/lib/organisms/CustomPopup/CustomPopup", () => ({
  default: ({ children, isOpen }: { children: ReactNode; isOpen: boolean }) =>
    isOpen ? children : null,
}));
vi.mock("~/lib/atoms/RIcon", () => ({ RIcon: () => null }));
vi.mock("~/lib/atoms/RTypography/RHeading", () => ({
  RHeading: ({ children }: { children: ReactNode }) => children,
}));

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.clearAllMocks();
  mocks.holdDeposit.mockReturnValue(mocks.releaseDeposit);
  mocks.intentsReview = { phase: "form" };
  mocks.options = fixtureCatalog.options;
  const dropReview = () => {
    mocks.intentsReview = { phase: "form" };
  };
  mocks.cancelReview.mockImplementation(dropReview);
  mocks.selectAsset.mockImplementation(dropReview);
  mocks.fundingState = "broadcast";
  mocks.resumeIntent.mockReturnValue(false);
  mocks.bridge = { review: null, view: null, state: null };
  mocks.isWalletSend = false;
  mocks.isWalletConnected = true;
  mocks.isPhone = false;
  mocks.userAddress = "mv1test";
});

afterEach(() => {
  vi.unstubAllGlobals();
});

async function renderModal() {
  const element = document.createElement("div");
  const root = createRoot(element);
  const onClose = vi.fn();
  const render = (isOpen = true) =>
    act(async () =>
      root.render(
        <MemoryRouter>
          <RDepositFundsModal isOpen={isOpen} onClose={onClose} />
        </MemoryRouter>
      )
    );
  const button = (label: string) =>
    [...element.querySelectorAll("button")].find(
      (item) =>
        item.textContent === label || item.getAttribute("aria-label") === label
    ) as HTMLButtonElement | undefined;
  await render();
  return { element, root, render, button, onClose };
}

describe("RDepositFundsModal", () => {
  it("offers Any Network and From Mavryk only", async () => {
    const { element, root, button } = await renderModal();
    try {
      const tabs = [...element.querySelectorAll("[role=tab]")].map(
        (tab) => tab.textContent
      );
      expect(tabs).toEqual(["Any Network", "From Mavryk"]);
      expect(button("Any Network")!.getAttribute("aria-selected")).toBe("true");
      expect(element.textContent).toContain("Intents wallets");
      expect(element.textContent).not.toContain("Bridge From Ethereum");

      await act(async () => button("From Mavryk")!.click());
      expect(element.textContent).toContain("Receive view");
    } finally {
      await act(async () => root.unmount());
    }
  });

  it("asks for the Equiteez wallet before showing a Mavryk address", async () => {
    mocks.userAddress = null;
    const { element, root, button } = await renderModal();
    try {
      await act(async () => button("From Mavryk")!.click());
      expect(element.textContent).not.toContain("Receive view");
      expect(button("Connect Mavryk Wallet")).toBeDefined();
    } finally {
      await act(async () => root.unmount());
    }
  });

  it("connects a wallet first, then opens the deposit form", async () => {
    mocks.isWalletConnected = false;
    const { element, root, button } = await renderModal();
    try {
      await act(async () => button("Connect wallet")!.click());
      expect(element.textContent).toContain("Connect a wallet");
      await act(async () => button("Close wallets")!.click());
      expect(element.textContent).toContain("Intents wallets");
      await act(async () => button("Connect wallet")!.click());
      await act(async () => button("Wallet connected")!.click());
      expect(element.textContent).toContain("Intents details");
      expect(mocks.connectWallet).not.toHaveBeenCalled();
    } finally {
      await act(async () => root.unmount());
    }
  });

  it("shows the wallet list although a wallet is connected", async () => {
    const { element, root, button } = await renderModal();
    try {
      await act(async () => button("Connect wallet")!.click());
      expect(element.textContent).toContain("Connect a wallet");
      expect(mocks.signOut).not.toHaveBeenCalled();
      await act(async () => button("Close wallets")!.click());
      expect(element.textContent).toContain("Intents wallets");
    } finally {
      await act(async () => root.unmount());
    }
  });

  it("disconnects the wallet on phones before opening RainbowKit's modal", async () => {
    mocks.isPhone = true;
    const { element, root, render, button } = await renderModal();
    try {
      await act(async () => button("Connect wallet")!.click());
      expect(mocks.signOut).toHaveBeenCalledTimes(1);
      // RainbowKit's modal cannot open yet.
      expect(mocks.connectWallet).not.toHaveBeenCalled();
      expect(element.textContent).toContain("Intents wallets");
      mocks.isWalletConnected = false;
      await render();
      expect(mocks.connectWallet).toHaveBeenCalledTimes(1);
      mocks.isWalletConnected = true;
      await render();
      expect(element.textContent).toContain("Intents details");
      // "Change" does the same from step 2.
      await act(async () => button("Connect wallet")!.click());
      expect(mocks.signOut).toHaveBeenCalledTimes(2);
      expect(element.textContent).toContain("Intents wallets");
    } finally {
      await act(async () => root.unmount());
    }
  });

  it("uses RainbowKit's own modal on phones", async () => {
    mocks.isWalletConnected = false;
    mocks.isPhone = true;
    const { element, root, render, button } = await renderModal();
    try {
      await act(async () => button("Connect wallet")!.click());
      expect(mocks.connectWallet).toHaveBeenCalledTimes(1);
      expect(element.textContent).toContain("Intents wallets");
      mocks.isWalletConnected = true;
      await render();
      expect(element.textContent).toContain("Intents details");
    } finally {
      await act(async () => root.unmount());
    }
  });

  it("changes the wallet from the form and returns to it", async () => {
    const { element, root, button } = await renderModal();
    try {
      await act(async () => button("Connect wallet")!.click());
      await act(async () => button("Wallet connected")!.click());
      await act(async () => button("Connect wallet")!.click());
      expect(element.textContent).toContain("Connect a wallet");
      await act(async () => button("Close wallets")!.click());
      expect(element.textContent).toContain("Intents details");
      expect(mocks.signOut).not.toHaveBeenCalled();
    } finally {
      await act(async () => root.unmount());
    }
  });

  it("never sends from the connected wallet in the external flow", async () => {
    mocks.isWalletSend = true;
    const { element, root, button } = await renderModal();
    try {
      expect(mocks.showDepositAddress).not.toHaveBeenCalled();
      await act(async () => button("Send external")!.click());
      expect(element.textContent).toContain("Intents external");
      expect(element.textContent).toContain("Send From External Wallet");
      expect(mocks.depositWallet).toHaveBeenLastCalledWith(
        expect.objectContaining({ userAddress: null, isConnected: false })
      );
      expect(mocks.showDepositAddress).toHaveBeenCalled();
    } finally {
      await act(async () => root.unmount());
    }
  });

  it("goes from wallets to details and back with the header arrow", async () => {
    const { element, root, button } = await renderModal();
    try {
      expect(button("Back")).toBeUndefined();
      await act(async () => button("Connect wallet")!.click());
      await act(async () => button("Wallet connected")!.click());
      expect(element.textContent).toContain("Intents details");
      // Step 2 has no method tabs, as in the design.
      expect(element.querySelector("[role=tablist]")).toBeNull();
      await act(async () => button("Back")!.click());
      expect(element.textContent).toContain("Intents wallets");
      expect(element.querySelector("[role=tablist]")).not.toBeNull();
    } finally {
      await act(async () => root.unmount());
    }
  });

  it("shows a picker in place of the form and returns from it", async () => {
    const { element, root, button } = await renderModal();
    try {
      await act(async () => button("Open wallet")!.click());
      expect(element.textContent).toContain("Picker wallet");
      expect(element.querySelector("[role=tablist]")).toBeNull();
      await act(async () => button("Picker wallet")!.click());
      expect(element.querySelector("[role=tablist]")).not.toBeNull();
    } finally {
      await act(async () => root.unmount());
    }
  });

  it("shows the review screen while a request is reviewed", async () => {
    mocks.intentsReview = { phase: "review", localId: "local-1" };
    const { element, root } = await renderModal();
    try {
      expect(element.textContent).toContain("Intents review");
      expect(element.querySelector("[role=tablist]")).toBeNull();
    } finally {
      await act(async () => root.unmount());
    }
  });

  describe("another pick on the deposit address screen", () => {
    const arbitrum = fixtureCatalog.options.find(
      ({ asset, network }) => asset.symbol === "USDC" && network.key === "arb"
    )!;
    beforeEach(() => {
      mocks.intentsReview = {
        phase: "operation",
        localId: "local-1",
        option: fixtureOption,
      };
    });

    it("keeps the address when the same coin or network is picked", async () => {
      const { element, root, button } = await renderModal();
      try {
        await act(async () => button("Coin USDC")!.click());
        await act(async () => button(fixtureOption.assetId)!.click());
        expect(element.textContent).toContain("Intents review");
        expect(mocks.cancelReview).not.toHaveBeenCalled();
        expect(mocks.selectAsset).not.toHaveBeenCalled();
      } finally {
        await act(async () => root.unmount());
      }
    });

    it("opens the form with the new network and the same amount", async () => {
      const { element, root, button } = await renderModal();
      try {
        await act(async () => button(arbitrum.assetId)!.click());
        expect(mocks.selectAsset).toHaveBeenCalledWith(arbitrum.assetId);
        expect(mocks.setAmount).toHaveBeenLastCalledWith("5000");
        expect(element.textContent).toContain("Intents external");
        expect(element.textContent).toContain("Coin USDC, network picked");
      } finally {
        await act(async () => root.unmount());
      }
    });

    it("drops the deposit for another coin, which needs its network", async () => {
      const { element, root, button } = await renderModal();
      try {
        await act(async () => button("Coin ETH")!.click());
        expect(mocks.cancelReview).toHaveBeenCalled();
        expect(mocks.setAmount).toHaveBeenLastCalledWith(undefined);
        expect(element.textContent).toContain("Intents external");
        expect(element.textContent).toContain("Coin ETH, network open");
      } finally {
        await act(async () => root.unmount());
      }
    });

    it("clears the amount for a coin picked together with its network", async () => {
      const { element, root, button } = await renderModal();
      try {
        const [coin, network] = [
          button("Coin SOL")!,
          button(fixtureSolanaOption.assetId)!,
        ];
        // The dropdown reports both in one click.
        await act(async () => {
          coin.click();
          network.click();
        });
        expect(mocks.selectAsset).toHaveBeenCalledWith(
          fixtureSolanaOption.assetId
        );
        expect(mocks.setAmount).not.toHaveBeenCalledWith("5000");
        expect(element.textContent).toContain("Coin SOL, network picked");
      } finally {
        await act(async () => root.unmount());
      }
    });
  });

  it("resets the flow when closed and reopens on the first step", async () => {
    const { element, root, render, button, onClose } = await renderModal();
    try {
      await act(async () => button("Connect wallet")!.click());
      await act(async () => button("Wallet connected")!.click());
      await act(async () => button("Close")!.click());
      expect(onClose).toHaveBeenCalled();
      expect(mocks.resetIntents).toHaveBeenCalled();
      expect(mocks.resetEthereumError).toHaveBeenCalled();
      await render(false);
      await render(true);
      expect(element.textContent).toContain("Intents wallets");
    } finally {
      await act(async () => root.unmount());
    }
  });

  it("holds the widget card of the deposit it shows, until it closes", async () => {
    const { element, root, render } = await renderModal();
    try {
      mocks.intentsReview = { phase: "tracking", localId: "local-1" };
      await render();
      expect(element.textContent).toContain("Intents status");
      expect(mocks.holdDeposit).toHaveBeenCalledWith("intent:local-1");
      await render(false);
      expect(mocks.releaseDeposit).toHaveBeenCalled();
    } finally {
      await act(async () => root.unmount());
    }
  });

  it("opens on the first step while an earlier deposit is running", async () => {
    mocks.resumeIntent.mockReturnValue(true);
    const { element, root, render } = await renderModal();
    try {
      await render(false);
      await render(true);
      expect(mocks.resumeIntent).not.toHaveBeenCalled();
      expect(element.textContent).toContain("Intents wallets");
    } finally {
      await act(async () => root.unmount());
    }
  });

  it("confirms a deposit sent from the modal, then shows its progress", async () => {
    mocks.intentsReview = { phase: "operation", localId: "local-1" };
    const { element, root, render, button } = await renderModal();
    try {
      expect(element.textContent).toContain("Intents review");
      mocks.intentsReview = { phase: "tracking", localId: "local-1" };
      await render();
      expect(element.textContent).toContain("Deposit Submitted");
      await act(async () => button("Deposit Submitted")!.click());
      expect(element.textContent).toContain("Intents status");
    } finally {
      await act(async () => root.unmount());
    }
  });

  it("goes straight to the progress when the send needs attention", async () => {
    mocks.intentsReview = { phase: "operation", localId: "local-1" };
    mocks.fundingState = "unknown";
    const { element, root, render } = await renderModal();
    try {
      mocks.intentsReview = { phase: "tracking", localId: "local-1" };
      await render();
      expect(element.textContent).toContain("Intents status");
      expect(element.textContent).not.toContain("Deposit Submitted");
    } finally {
      await act(async () => root.unmount());
    }
  });

  it("shows the bridge review, then Deposit Submitted and the bridge progress", async () => {
    mocks.bridge = {
      review: { key: "bridge" },
      view: "review",
      state: { operationId: "bridge-1", isBusy: true, error: null },
    };
    const { element, root, render, button } = await renderModal();
    try {
      expect(element.textContent).toContain("Bridge review");
      // The widget card waits while the modal shows the running deposit.
      expect(mocks.holdDeposit).toHaveBeenCalledWith("bridge-1");
      mocks.bridge = {
        ...mocks.bridge,
        view: "tracking",
        state: { operationId: "bridge-1", isBusy: true, error: null },
      };
      await render();
      expect(element.textContent).toContain("Deposit Submitted");
      await act(async () => button("Deposit Submitted")!.click());
      expect(element.textContent).toContain("Bridge status");
      await render(false);
      expect(mocks.releaseDeposit).toHaveBeenCalled();
    } finally {
      await act(async () => root.unmount());
    }
  });

  it("leaves the bridge review with the back arrow", async () => {
    mocks.bridge = { review: { key: "bridge" }, view: "review", state: null };
    const { root, button } = await renderModal();
    try {
      await act(async () => button("Bridge review")!.click());
      expect(mocks.closeBridgeReview).toHaveBeenCalled();
    } finally {
      await act(async () => root.unmount());
    }
  });
});
