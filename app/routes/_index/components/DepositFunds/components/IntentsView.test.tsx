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

type Step = Exclude<IntentsFormStep, "connect">;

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
  isTokenPicked = true,
  coin = null,
}: {
  deposit?: IntentsDepositController;
  ethereumWallet?: EthereumContext;
  reviewError?: string;
  step?: Step;
  isTokenPicked?: boolean;
  coin?: string | null;
} = {}) =>
  renderToString(
    <IntentsView
      coin={coin}
      deposit={deposit}
      ethereumWallet={ethereumWallet}
      isMavrykBusy={false}
      isTokenPicked={isTokenPicked}
      onCoinChange={vi.fn()}
      onConnectMavryk={vi.fn()}
      onConnectWallet={vi.fn()}
      onOpenPicker={vi.fn()}
      onReview={vi.fn()}
      onSendExternal={vi.fn()}
      onTokenPicked={vi.fn()}
      reviewError={reviewError}
      step={step}
      walletName="MetaMask"
    />
  ).replace(/<!-- -->/g, "");

/** The text shown, without tags: addresses and labels span elements. */
const toText = (html: string) =>
  html.replace(/<[^>]+>/g, "").replace(/&#x27;/g, "'");

const disabledButton = (label: string) =>
  new RegExp(`<button[^>]*disabled=""[^>]*><span[^>]*>${label}<`);
/** A Step 1 card: its button is disabled or not as a whole. */
const disabledCard = (title: string) =>
  new RegExp(`<button[^>]*disabled=""[^>]*>(?:(?!</button>).)*>${title}<`, "s");

const disconnected = {
  ...wallet,
  userAddress: null,
  isConnected: false,
} as unknown as EthereumContext;

describe("IntentsView wallets step", () => {
  it("offers a connected wallet or an external send", () => {
    const html = render({ step: "wallets", ethereumWallet: disconnected });
    expect(html).toMatch(/aria-current="step"[^>]*>Step 1\. Connect</);
    expect(html).toContain("Step 2. Deposit");
    expect(html).toContain(">Connect Wallet<");
    expect(html).toContain("Recommended");
    expect(html).toContain(">Send From External Wallet<");
    expect(html).toContain("No connection needed");
    expect(html).not.toContain('disabled=""');
    expect(html).not.toContain("Connect Mavryk Wallet");
  });

  it("asks for the Equiteez wallet first", () => {
    const html = render({
      step: "wallets",
      deposit: controller({ recipient: null }),
    });
    expect(html).toContain("Connect your Equiteez wallet first");
    expect(html).toContain("Connect Mavryk Wallet");
    expect(html).not.toMatch(disabledButton("Connect Mavryk Wallet"));
    expect(html).toMatch(disabledCard("Connect Wallet"));
    expect(html).toMatch(disabledCard("Send From External Wallet"));
  });

  it("offers only the wallet send when 1Click is off", () => {
    const html = render({
      step: "wallets",
      deposit: controller({ isBridgeOnly: true }),
    });
    expect(html).toMatch(disabledCard("Send From External Wallet"));
    expect(html).toContain("Unavailable right now");
    expect(html).not.toContain("exchange");
  });
});

describe("IntentsView details step", () => {
  it("shows the sending wallet, both amounts and the rate", () => {
    const html = render();
    const text = toText(html);
    expect(html).toMatch(/aria-current="step"[^>]*>Step 2\. Deposit</);
    expect(text).toContain("MetaMask");
    // The full address, never a shortened one.
    expect(text).toContain(sourceAddress);
    expect(text).toContain("Change");
    expect(text).toContain("You deposit");
    expect(text).toContain("USDC");
    expect(text).toContain("Base");
    expect(text).toContain("You get");
    expect(text).toContain("wUSDT");
    expect(text).toContain("≈ 24.92");
    expect(text).toMatch(/1.*USDC≈0\.99684.*wUSDT/);
    expect(text).toContain("Arrives in ~35 sec");
    expect(html).toContain("How it works. 1Click converts your 25.00 USDC");
    expect(text).toContain("Powered by NEAR Intents");
    // The connected wallet takes refunds: no refund address field.
    expect(html).not.toContain("Refund address on");
    // Minimum, fee and price protection are reviewed on the next screen.
    expect(html).not.toContain("Price protection");
    expect(html).toContain("Review Deposit");
    expect(html).not.toMatch(disabledButton("Review Deposit"));
  });

  it("shows no token until one is picked", () => {
    const html = render({ isTokenPicked: false });
    expect(html).toContain("Select Token");
    expect(html).toContain("Select a token to see the rate");
    expect(html).toMatch(disabledButton("Select A Token"));
    expect(html).not.toContain("USDC");
    expect(html).not.toContain("How it works.");
  });

  it("asks for an amount", () => {
    const html = render({
      deposit: controller({
        amount: undefined,
        preview: undefined,
        previewStatus: "idle",
        canReview: false,
      }),
    });
    expect(html).toContain("Enter an amount to see the rate");
    expect(html).toMatch(disabledButton("Enter An Amount"));
  });

  it("asks for and confirms a refund address on non-EVM networks", () => {
    const solana = {
      selected: fixtureSolanaOption,
      network: fixtureSolanaOption.network,
      canWalletSend: false,
      isRefundFromWallet: false,
      canReview: false,
    };
    const missing = render({ deposit: controller(solana) });
    expect(missing).toContain("Refund address on Solana");
    expect(missing).toMatch(disabledButton("Add A Refund Address"));
    const html = render({
      deposit: controller({
        ...solana,
        refundInput: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm",
      }),
    });
    expect(html).toContain("I control this Solana address");
    expect(html).toContain("no checksum");
    expect(html).not.toContain("Use maximum");
    expect(html).toMatch(disabledButton("Confirm The Refund Address"));
  });

  it("says when the connected wallet can't send the token itself", () => {
    const html = toText(
      render({
        deposit: controller({
          canWalletSend: false,
          isRefundFromWallet: false,
          canReview: false,
        }),
      })
    );
    expect(html).toContain("MetaMask can't send USDC on Base from here.");
    expect(html).toContain("You'll get a deposit address");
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
    expect(toText(offer)).toContain("Solana Wallet");
    expect(offer).not.toMatch(disabledButton("Connect"));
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
    expect(toText(connected)).toContain(
      "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm"
    );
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
    ).toContain("Getting the rate…");
    const html = render({
      deposit: controller({
        preview: undefined,
        previewStatus: "error",
        previewError: "This amount is too low to swap.",
        canReview: false,
      }),
    });
    expect(html).toContain("This amount is too low to swap.");
    expect(html).toContain("No rate right now");
    expect(html).toContain("Try again");
    // A price can fail because of the limit itself: it is offered here.
    expect(html).toContain("Price protection");
  });

  it("asks for the Mavryk wallet when it is not connected", () => {
    const html = render({ deposit: controller({ recipient: null }) });
    expect(html).toContain("Connect Mavryk Wallet");
    expect(html).not.toContain("Review Deposit");
  });

  it("explains when nothing is offered", () => {
    const html = render({
      deposit: controller({
        catalogError: "Deposits are unavailable right now.",
        selected: undefined,
        network: undefined,
      }),
    });
    expect(html).toContain("Deposits are unavailable right now.");
    expect(html).toContain("still works.");
    expect(html).not.toContain("Review Deposit");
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

  it("shows the bridge's 1:1 rate and time instead of a price", () => {
    const text = toText(render({ deposit: bridgeController() }));
    expect(text).toContain("USDT");
    expect(text).toContain("Arbitrum Sepolia");
    expect(text).toMatch(/USDT=1\.0000.*wUSDT/);
    expect(text).toContain("10.00");
    expect(text).not.toContain("≈");
    expect(text).toContain("Arrives in 3–5 min");
    expect(text).toContain("Powered by mBridge");
    expect(text).not.toContain("Price protection");
    expect(text).not.toContain("Refund address");
    expect(text).toContain("Review Deposit");
  });

  it("asks for an EVM wallet before a bridge deposit", () => {
    const html = render({
      deposit: bridgeController({
        canWalletSend: false,
        sourceWallet: undefined,
        canReview: false,
      }),
      ethereumWallet: disconnected,
    });
    expect(html).toMatch(/<button[^>]*><span[^>]*>Connect Wallet</);
    expect(html).not.toMatch(disabledButton("Connect Wallet"));
    expect(html).not.toContain("Review Deposit");
  });

  it("explains an amount above the balance and offers the maximum", () => {
    const html = render({
      deposit: controller({
        amount: new BigNumber(250),
        amountError: "Insufficient USDC balance.",
        preview: undefined,
        previewStatus: "idle",
        canReview: false,
      }),
    });
    expect(toText(html)).toContain("Only 100.00 USDC available. Use max");
    expect(html).toMatch(disabledButton("Not Enough Balance"));
    expect(html).toContain("Change the amount to see the rate");
  });

  it("keeps the rate for an amount above the balance", () => {
    const text = toText(
      render({
        deposit: controller({
          amount: new BigNumber(250),
          amountError: "Insufficient USDC balance.",
          canReview: false,
        }),
      })
    );
    expect(text).toContain("Only 100.00 USDC available. Use max");
    expect(text).toMatch(/1USDC≈/);
    expect(text).not.toContain("Change the amount to see the rate");
    expect(text).toContain("Not Enough Balance");
  });

  it("offers another token or an external send without a balance", () => {
    const html = render({
      deposit: controller({
        amount: undefined,
        preview: undefined,
        previewStatus: "idle",
        canReview: false,
        sourceBalance: {
          balance: new BigNumber(0),
          rawBalance: "0",
          status: "ready",
          refetch: vi.fn(),
        } as never,
      }),
    });
    expect(toText(html)).toContain(
      "No USDC on Base in this wallet. Choose another token or send from an external wallet."
    );
  });

  it("shows other amount errors as they are", () => {
    const html = render({
      deposit: controller({
        amountError: "Use at most 6 decimals.",
        preview: undefined,
        previewStatus: "idle",
        canReview: false,
      }),
    });
    expect(html).toContain("Use at most 6 decimals.");
  });

  it("surfaces review errors", () => {
    expect(render({ reviewError: "Sponsorship is unavailable." })).toContain(
      "Sponsorship is unavailable."
    );
  });
});

describe("IntentsView external step", () => {
  const external = controller({
    canWalletSend: false,
    walletAddress: null as never,
    isRefundFromWallet: false,
    canReview: false,
  });

  it("starts with the coin and the network", () => {
    const html = render({
      deposit: external,
      ethereumWallet: disconnected,
      isTokenPicked: false,
      step: "external",
    });
    expect(html).toContain("Select Coin");
    expect(html).toContain("Select Network");
    expect(html).not.toContain("You deposit");
    expect(html).not.toContain("Step 2. Deposit");
    expect(html).not.toContain("Review Deposit");
  });

  it("opens the network list for a coin that still needs its network", () => {
    const html = render({
      deposit: external,
      ethereumWallet: disconnected,
      coin: "USDC",
      isTokenPicked: false,
      step: "external",
    });
    expect(html).toMatch(/aria-label="Network"[^>]*role="listbox"/);
    expect(html).toContain("Arbitrum One");
  });

  it("then asks for the amount and a refund address, never a wallet", () => {
    const html = render({
      deposit: external,
      ethereumWallet: disconnected,
      coin: "USDC",
      step: "external",
    });
    expect(html).toContain("You deposit");
    expect(html).toContain("Refund address on Base");
    expect(html).not.toContain('role="listbox"');
    expect(html).toMatch(disabledButton("Add A Refund Address"));
    expect(html).not.toContain("Connect Wallet");
    expect(html).not.toContain("Use maximum");
  });

  it("does not offer an address for the direct bridge", () => {
    const html = render({
      deposit: controller({
        selected: INTENT_BRIDGE_OPTION,
        network: INTENT_BRIDGE_OPTION.network,
        isBridge: true,
        isBridgeOnly: true,
      }),
      coin: "USDT",
      step: "external",
    });
    expect(html).toContain("external wallet are unavailable right now");
    expect(html).not.toContain("You deposit");
  });
});
