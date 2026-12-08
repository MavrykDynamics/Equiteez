import { BigNumber } from "bignumber.js";
import type { ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { IntentsDepositController } from "~/hooks/useIntentsDeposit";
import {
  fixtureCatalog,
  fixtureOption,
  fixtureSolanaOption,
  preview,
} from "~/lib/intents/intents.fixtures";
import type { EthereumContext } from "~/providers/EthereumProvider/ethereum.provider.types";
import {
  createFakeWalletAdapter,
  fakeIntentWalletsContext,
} from "~/lib/intents/wallets/intentWallet.fixtures";
import { emptyIntentHoldings } from "~/lib/intents/intentHoldings";
import {
  INTENT_BRIDGE_DESTINATION,
  INTENT_BRIDGE_OPTION,
} from "~/lib/intents/intentBridge";
import { IntentsView, type IntentsFormStep } from "./IntentsView";

vi.mock("~/lib/organisms/REthereumWalletDropdown", () => ({
  REthereumWalletDropdown: () => <button>Connect Wallet</button>,
}));
const walletsContext = vi.hoisted(() => ({ value: null as unknown }));
vi.mock("~/providers/IntentWalletsProvider/IntentWalletsProvider", () => ({
  useIntentWalletsContext: () => walletsContext.value,
}));
vi.mock("~/lib/atoms/RTooltip/RTooltip", () => ({
  RTooltip: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("./IntentsTokenMenu", () => ({ IntentsTokenMenu: () => null }));

walletsContext.value = fakeIntentWalletsContext();
const recipient = "mv19MAVgCDwzuNMWprbHrUZhznoH8n9NWGWt";
const sourceAddress = "0x1111111111111111111111111111111111111111";

function controller(
  overrides: Partial<IntentsDepositController> = {}
): IntentsDepositController {
  return {
    catalog: {
      status: "ready",
      error: null,
      options: fixtureCatalog.options,
      settlement: fixtureCatalog.settlement,
      refetch: vi.fn(),
    },
    catalogError: null,
    isBridgeOnly: false,
    selected: fixtureOption,
    network: fixtureOption.network,
    destination: fixtureCatalog.settlement!.destination,
    isBridge: false,
    bridgeEstimate: { isLoading: false, fee: null, symbol: "ETH", time: null },
    recipient,
    walletAddress: sourceAddress,
    canWalletSend: true,
    sourceWallet: sourceAddress,
    sendingWalletName: "MetaMask",
    sourceBalance: {
      balance: new BigNumber(100),
      rawBalance: "100000000",
      status: "ready",
      refetch: vi.fn(),
    },
    amount: new BigNumber(25),
    setAmount: vi.fn(),
    amountError: null,
    slippageBps: 100,
    setSlippageBps: vi.fn(),
    slippageError: null,
    refundAddress: sourceAddress,
    refundInput: "",
    setRefundInput: vi.fn(),
    refundError: null,
    isRefundFromWallet: true,
    isRefundConfirmed: false,
    setIsRefundConfirmed: vi.fn(),
    preview: preview(),
    previewStatus: "ready",
    previewError: null,
    refetchPreview: vi.fn(),
    canReview: true,
    isPreparingReview: false,
    isWrongNetwork: false,
    isSwitching: false,
    networkError: null,
    selectAsset: vi.fn(),
    switchToSource: vi.fn(),
    resetForm: vi.fn(),
    holdings: emptyIntentHoldings,
    ...overrides,
  } as unknown as IntentsDepositController;
}

const wallet = {
  userAddress: sourceAddress,
  isConnected: true,
  isConnecting: false,
  isReconnecting: false,
  error: null,
  connect: vi.fn(),
  signOut: vi.fn(),
} as unknown as EthereumContext;

const render = ({
  deposit = controller(),
  ethereumWallet = wallet,
  reviewError,
  step = "details",
}: {
  deposit?: IntentsDepositController;
  ethereumWallet?: EthereumContext;
  reviewError?: string;
  step?: IntentsFormStep;
} = {}) =>
  renderToString(
    <IntentsView
      deposit={deposit}
      ethereumWallet={ethereumWallet}
      isMavrykBusy={false}
      onConnectMavryk={vi.fn()}
      onOpenPicker={vi.fn()}
      onReview={vi.fn()}
      onStepChange={vi.fn()}
      reviewError={reviewError}
      step={step}
      walletName="MetaMask"
    />
  ).replace(/<!-- -->/g, "");

const disabledButton = (label: string) =>
  new RegExp(`<button[^>]*disabled=""[^>]*><span[^>]*>${label}<`);

const disconnected = {
  ...wallet,
  userAddress: null,
  isConnected: false,
} as unknown as EthereumContext;

describe("IntentsView wallets step", () => {
  it("shows both connected wallets and lets the user continue", () => {
    const html = render({ step: "wallets" });
    expect(html).toMatch(/aria-current="step"[^>]*>Step 1\. Connect</);
    expect(html).toContain("Step 2. Deposit");
    expect(html).toContain("Send From");
    expect(html).toContain("Receive To");
    expect(html).toContain("0x1111…1111");
    expect(html).toContain("mv19MA…NWGWt".slice(0, 6));
    expect(html).toContain("MetaMask");
    expect(html).toContain("Mavryk Wallet");
    expect(html).toContain("Disconnect");
    expect(html).not.toMatch(disabledButton("Continue"));
  });

  it("treats the EVM wallet as optional", () => {
    const html = render({ step: "wallets", ethereumWallet: disconnected });
    expect(html).toContain("Any Wallet");
    expect(html).toContain("Not Connected");
    expect(html).toContain("Connect Wallet");
    expect(html).toContain("Your Mavryk wallet is already connected.");
    expect(html).toContain("pay from any wallet or exchange");
    expect(html).not.toMatch(disabledButton("Continue"));
  });

  it("asks for the Mavryk wallet", () => {
    const html = render({
      step: "wallets",
      deposit: controller({ recipient: null }),
    });
    expect(html).toContain("Connect your Mavryk wallet to continue.");
    expect(html).toMatch(disabledButton("Continue"));
  });
});

describe("IntentsView details step", () => {
  it("shows the route, send and receive cards and the preview", () => {
    const html = render();
    expect(html).toMatch(/aria-current="step"[^>]*>Step 2\. Deposit</);
    expect(html).toContain("MetaMask");
    expect(html).toContain("0x1111…1111");
    expect(html).toContain("Mavryk Wallet");
    expect(html).toContain(">Send<");
    expect(html).toContain("Change token, USDC");
    expect(html).toContain(">Receive<");
    expect(html).toContain("wUSDT");
    expect(html).toContain('value="24.921"');
    // The connected wallet takes refunds: no refund address field.
    expect(html).not.toContain("Refund address on");
    expect(html).not.toContain("Token to receive");
    expect(html).toContain("Minimum received");
    expect(html).toContain("24.6 wUSDT");
    expect(html).toContain("0.004 USDT0");
    expect(html).toContain("Estimated Time");
    expect(html).toContain("~35 s");
    expect(html).toMatch(/aria-expanded="false"[^>]*>1%/);
    expect(html).toContain("Review Deposit");
    expect(html).not.toMatch(disabledButton("Review Deposit"));
  });

  it("asks for and confirms a refund address on non-EVM networks", () => {
    const html = render({
      deposit: controller({
        selected: fixtureSolanaOption,
        network: fixtureSolanaOption.network,
        canWalletSend: false,
        isRefundFromWallet: false,
        refundInput: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm",
        canReview: false,
      }),
    });
    expect(html).toContain("Refund address on Solana");
    expect(html).toContain("Any Wallet");
    expect(html).toContain("Wallet or exchange");
    expect(html).toContain("I control this Solana address");
    expect(html).toContain("no checksum");
    expect(html).not.toContain("Use maximum");
    expect(html).toMatch(disabledButton("Review Deposit"));
  });

  it("offers to connect the network's wallet, or shows the connected one", () => {
    const solana = {
      selected: fixtureSolanaOption,
      network: fixtureSolanaOption.network,
      canWalletSend: false,
      isRefundFromWallet: false,
    };
    const adapter = createFakeWalletAdapter("solana", { address: "EKpQ" });
    walletsContext.value = fakeIntentWalletsContext({}, { solana: adapter });
    const offer = render({ deposit: controller(solana) });
    expect(offer).toContain("Send From");
    expect(offer).toContain("Connect a Solana wallet");
    expect(offer).toContain("Or pay from any wallet or exchange");
    walletsContext.value = fakeIntentWalletsContext(
      {
        solana: {
          walletId: "fake",
          walletName: "Phantom",
          address: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm",
        },
      },
      { solana: adapter }
    );
    const connected = render({
      deposit: controller({
        ...solana,
        canWalletSend: true,
        isRefundFromWallet: true,
        sendingWalletName: "Phantom",
        sourceWallet: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm",
      }),
    });
    expect(connected).toContain("Phantom");
    expect(connected).toContain("EKpQGS…zcjm");
    expect(connected).toContain("Disconnect");
    walletsContext.value = fakeIntentWalletsContext();
  });

  it("shows refund address errors", () => {
    const html = render({
      deposit: controller({
        isRefundFromWallet: false,
        refundInput: "0x1",
        refundError: "This is not a valid Base address.",
      }),
    });
    expect(html).toContain("This is not a valid Base address.");
    expect(html).not.toContain("I control this");
  });

  it("shows preview loading and errors with a retry", () => {
    expect(
      render({
        deposit: controller({ preview: undefined, previewStatus: "loading" }),
      })
    ).toContain("Getting a price");
    const html = render({
      deposit: controller({
        preview: undefined,
        previewStatus: "error",
        previewError: "This amount is too low to swap.",
        canReview: false,
      }),
    });
    expect(html).toContain("This amount is too low to swap.");
    expect(html).toContain("Retry");
    expect(html).not.toContain("Minimum received");
  });

  it("asks for the Mavryk wallet when it is not connected", () => {
    const html = render({ deposit: controller({ recipient: null }) });
    expect(html).toContain("Connect Mavryk Wallet");
    expect(html).not.toContain("Review Deposit");
  });

  it("renders the error catalog state when nothing is offered", () => {
    const html = render({
      deposit: controller({
        catalog: {
          status: "error",
          error: null,
          options: [],
          refetch: vi.fn(),
        } as never,
        selected: undefined,
        network: undefined,
      }),
    });
    expect(html).toContain("unavailable right now. From Mavryk still works.");
    expect(html).toContain("Try Again");
  });

  it("keeps the form when 1Click is unavailable but an asset is offered", () => {
    const html = render({
      deposit: controller({
        catalogError:
          "Cross-chain deposits are not enabled on this deployment yet.",
      }),
    });
    expect(html).not.toContain("Deposits are unavailable");
    expect(html).toContain("Review Deposit");
  });

  const bridgeController = (
    overrides: Partial<IntentsDepositController> = {}
  ) =>
    controller({
      selected: INTENT_BRIDGE_OPTION,
      network: INTENT_BRIDGE_OPTION.network,
      destination: INTENT_BRIDGE_DESTINATION,
      isBridge: true,
      amount: new BigNumber(10),
      preview: undefined,
      previewStatus: "idle",
      bridgeEstimate: {
        isLoading: false,
        fee: "0.000012",
        symbol: "ETH",
        time: null,
      },
      ...overrides,
    });

  it("keeps the bridge form while 1Click metadata is still loading", () => {
    const html = render({
      deposit: bridgeController({
        catalog: {
          status: "loading",
          error: null,
          options: [INTENT_BRIDGE_OPTION],
          refetch: vi.fn(),
        } as never,
      }),
    });
    expect(html).not.toContain("Loading supported assets");
    expect(html).not.toContain("Other networks are unavailable");
    expect(html).toContain("Review Deposit");
  });

  it("goes on with the bridge alone when 1Click is off", () => {
    const html = render({
      deposit: bridgeController({
        catalog: {
          status: "error",
          error: null,
          options: [INTENT_BRIDGE_OPTION],
          refetch: vi.fn(),
        } as never,
        isBridgeOnly: true,
      }),
    });
    expect(html).not.toContain("Deposits are unavailable");
    expect(html).toContain(
      "Other networks are unavailable right now. You can still deposit USDT from Arbitrum Sepolia."
    );
    expect(html).toContain("Try Again");
    expect(html).toContain("Review Deposit");
  });

  it("asks for the sending wallet only when 1Click is off", () => {
    const disconnected = {
      ...wallet,
      userAddress: undefined,
      isConnected: false,
    } as unknown as EthereumContext;
    const bridgeOnly = render({
      deposit: bridgeController({ isBridgeOnly: true }),
      ethereumWallet: disconnected,
      step: "wallets",
    });
    expect(bridgeOnly).toContain(
      "Connect the external wallet you&#x27;ll send from."
    );
    expect(bridgeOnly).not.toContain("any wallet or exchange");
    const withIntents = render({
      deposit: controller(),
      ethereumWallet: disconnected,
      step: "wallets",
    });
    expect(withIntents).toContain("any wallet or exchange");
  });

  it("shows the bridge's 1:1 amount, network fee and time instead of a price", () => {
    const html = render({ deposit: bridgeController() });
    expect(html).toContain("Change token, USDT");
    expect(html).toContain("wUSDT");
    expect(html).toContain("Network fee");
    expect(html).toContain("≈ 0.000012 ETH");
    expect(html).toContain("3–5 min");
    expect(html).not.toContain("Max slippage");
    expect(html).not.toContain("Minimum received");
    expect(html).not.toContain("Refund address");
    expect(html).toContain("Review Deposit");
  });

  it("asks for an EVM wallet before a bridge deposit", () => {
    const html = render({
      deposit: bridgeController({
        canWalletSend: false,
        sourceWallet: undefined,
        canReview: false,
      }),
    });
    expect(html).toContain("Connect EVM Wallet");
    expect(html).not.toMatch(disabledButton("Connect EVM Wallet"));
  });

  it("shows amount validation and a wrong-network switch", () => {
    const html = render({
      deposit: controller({
        amountError: "Insufficient USDC balance.",
        preview: undefined,
        previewStatus: "idle",
        canReview: false,
        isWrongNetwork: true,
      }),
    });
    expect(html).toContain("Insufficient USDC balance.");
    expect(html).toContain("Switch to Base");
    expect(html).not.toContain("Minimum received");
  });

  it("surfaces review errors", () => {
    expect(render({ reviewError: "Sponsorship is unavailable." })).toContain(
      "Sponsorship is unavailable."
    );
  });
});
