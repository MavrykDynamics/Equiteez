// @vitest-environment jsdom
import { act, forwardRef, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BigNumber } from "bignumber.js";
import type { AssetType } from "~/lib/apis/rwa/assets/assets.types";
import type { OrderbookExecutionConfig } from "~/lib/orderbook/orderbookConfig.types";
import { BUY, SELL } from "../consts";

const mocks = vi.hoisted(() => ({
  pollDepth: () => {},
  buy: vi.fn(),
  sell: vi.fn(),
  estimateBuy: vi.fn(),
  estimateSell: vi.fn(),
  balances: {} as Record<string, string>,
  toolkit: {} as Record<string, unknown>,
  userAddress: "wallet",
  openConnectWallet: vi.fn(),
  walletProvider: "mavryk_extension",
  isDirectEnabled: true,
  method: "mvrk" as "mvrk" | "gasless" | null,
  execution: {} as Record<string, unknown>,
  executionOptions: undefined as
    | {
        request: { kind: string; order: Record<string, unknown> };
        inputKey: string;
        validationMessage?: string;
        invokeDirect: () => void;
        onConfirmed: () => void;
      }
    | undefined,
  gasless: vi.fn(),
  credits: {} as Record<string, unknown>,
  lastActionOptions: undefined as
    | { getExecutionOverrides?: () => Record<string, unknown> }
    | undefined,
}));
vi.mock("~/contracts/orderbook.contract", () => ({
  orderbookBuy: mocks.buy,
  orderbookSell: mocks.sell,
  orderbookBuyEstimation: mocks.estimateBuy,
  orderbookSellEstimation: mocks.estimateSell,
}));
vi.mock("~/contracts/hooks/useContractAction", () => ({
  useContractAction: (
    action: (props: unknown) => void,
    props: unknown,
    _popup: unknown,
    _toasts: unknown,
    options: typeof mocks.lastActionOptions
  ) => {
    mocks.lastActionOptions = options;
    return {
      invokeAction: () => action(props),
      status: "idle",
    };
  },
}));
vi.mock("~/providers/GasPaymentProvider/GasPaymentProvider", () => ({
  useGasPayment: () => ({ method: mocks.method }),
}));
// Its own rules are tested in useOrderbookExecution.test.tsx
vi.mock("~/hooks/useOrderbookExecution", () => ({
  useOrderbookExecution: (
    options: NonNullable<typeof mocks.executionOptions>
  ) => {
    mocks.executionOptions = options;
    return {
      method: mocks.method,
      status: "idle",
      isWaiting: false,
      unavailable: null,
      failure: null,
      execute: async () => {
        if (options.validationMessage) return;
        if (mocks.method === "mvrk") options.invokeDirect();
        else mocks.gasless(options.request);
      },
      ...mocks.execution,
    };
  },
}));
vi.mock("~/lib/credits/useCredits", () => ({
  useCredits: () => ({ progress: null, ...mocks.credits }),
}));
vi.mock("~/templates/AddCreditsModal/AddGasCredits", () => ({
  AddGasCredits: ({ isOpen }: { isOpen: boolean }) =>
    isOpen ? <div data-add-credits /> : null,
}));
vi.mock("@remix-run/react", () => ({
  Link: ({ children, to }: { children: ReactNode; to: string }) => (
    <a href={to}>{children}</a>
  ),
}));
vi.mock("~/providers/WalletProvider/wallet.provider", () => ({
  useWalletContext: () => ({
    getToolkit: () => mocks.toolkit,
    identity: {
      epoch: 1,
      provider: mocks.walletProvider,
      chainId: "NetXmtMsNf69w1w",
    },
  }),
}));
vi.mock("~/providers/WalletProvider/dynamic/dynamic.config", () => ({
  // Email wallets may trade in these tests, so fee checks are what is seen
  isDynamicDirectEnabled: () => mocks.isDirectEnabled,
}));
vi.mock("~/templates/ConnectWalletModal/connectWalletModal.context", () => ({
  useConnectWallet: () => mocks.openConnectWallet,
}));
vi.mock("~/providers/UserProvider/user.provider", () => ({
  useUserContext: () => ({
    userAddress: mocks.userAddress,
    hasOrders: true,
    isKyced: true,
    userTokensBalances: mocks.balances,
  }),
}));
vi.mock("~/lib/apis/rwa", () => {
  const result = {
    loading: false,
    orderbookDepth: {
      token_address: "base",
      orderbook_address: "book",
      quote_token: { address: "quote", token_id: 0, decimals: 6 },
      best_ask: 30,
      best_bid: 30,
    },
  };
  // pollDepth() mimics the 10 s refetch: a new object with a new
  // generated_at and the same levels, kept until the next poll
  let current = result;
  let poll = 0;
  mocks.pollDepth = () => {
    current = {
      ...result,
      orderbookDepth: {
        ...result.orderbookDepth,
        generated_at: String((poll += 1)),
      } as typeof result.orderbookDepth,
    };
  };
  return {
    MAX_ORDERBOOK_DEPTH_LIMIT: 100,
    useOrderbookDepth: () => current,
  };
});
vi.mock("../hooks/useOrderbookTokenMetadata", () => ({
  useOrderbookTokenMetadata: () => ({
    isMetadataLoaded: true,
    baseTokenSlug: "base",
    quoteTokenSlug: "quote",
    baseTokenDecimals: 6,
    quoteTokenDecimals: 6,
    baseTokenMetadata: { decimals: 6, symbol: "RWA" },
    quoteTokenMetadata: { decimals: 6, symbol: "USD" },
  }),
}));
vi.mock("~/templates/BalanceInput", () => ({
  BalanceInputWithTotal: forwardRef<
    HTMLInputElement,
    {
      label: string;
      amount?: BigNumber;
      onChange: (value?: BigNumber) => void;
    }
  >(function Input({ label, amount, onChange }, ref) {
    return (
      <input
        ref={ref}
        aria-label={label}
        value={amount?.toFixed() ?? ""}
        onInput={(event) => onChange(new BigNumber(event.currentTarget.value))}
        readOnly
      />
    );
  }),
}));
vi.mock("~/lib/atoms/Button", () => ({
  Button: ({
    children,
    disabled,
    onClick,
  }: {
    children: ReactNode;
    disabled: boolean;
    onClick: () => void;
  }) => (
    <button data-submit disabled={disabled} onClick={onClick}>
      {children}
    </button>
  ),
}));
vi.mock("~/templates/ESnakeBlock/ESnakeblock", () => ({
  ESnakeblock: ({
    setSelectedOption,
  }: {
    setSelectedOption: (value: number) => void;
  }) => (
    <>
      {[50, 100].map((value) => (
        <button key={value} onClick={() => setSelectedOption(value)}>
          {value}%
        </button>
      ))}
    </>
  ),
}));
vi.mock("../components/FeesCard/FeesCard", () => ({
  FeesCard: ({
    totalAmount,
    gasFee,
    gasLabel,
  }: {
    totalAmount: BigNumber;
    gasFee: BigNumber;
    gasLabel?: string;
  }) => (
    <>
      <output data-gas-label>{gasLabel}</output>
      <output data-total>{totalAmount.toFixed()}</output>
      {/* Like FeesCard: an unavailable fee is "-", never zero */}
      <output data-gas-fee>
        {gasFee === undefined ? "-" : gasFee.toFixed()}
      </output>
    </>
  ),
}));
vi.mock("~/lib/atoms/Money", () => ({ default: () => null }));
vi.mock("~/templates/Alert/RAlert", () => ({
  RAlert: ({ children }: { children: ReactNode }) => <p>{children}</p>,
}));
vi.mock("~/lib/molecules/RHoverSwitch/RHoverSwitch", () => ({
  RHoverSwitch: ({
    onChange,
    options,
  }: {
    onChange: (id: string) => void;
    options: { id: string; label: string }[];
  }) => (
    <>
      {options.map((option) => (
        <button key={option.id} onClick={() => onChange(option.id)}>
          {option.label}
        </button>
      ))}
    </>
  ),
}));
vi.mock("~/lib/organisms/TabSwitcherV2/TabSwitcherV2", () => ({
  TabSwitcherV2: () => null,
}));
// The mobile Order Book sheet
vi.mock("~/lib/organisms/CustomPopup/CustomPopup", () => ({
  default: () => null,
}));
vi.mock("~/lib/organisms/OrderBookPopup/OrderBookTable", () => ({
  OrderBookTable: () => null,
}));
vi.mock("~/lib/atoms/RIcon/RIcon", () => ({ RIcon: () => null }));
vi.mock("../components/OrderExpiryBlock/OrderExpiryBlock", () => ({
  getOrderExpiryTimestamp: vi.fn(),
  OrderExpiryBlock: () => null,
}));
vi.mock("../components/TradeConfirmationPopup", () => ({
  TradeConfirmationPopup: () => null,
}));
vi.mock("app/utils/gtags.client", () => ({ event: vi.fn() }));

import { BuySellContent } from "./index";

let root: Root;
let container: HTMLDivElement;
const config: OrderbookExecutionConfig = {
  address: "book",
  baseTokenAddress: "base",
  rwaTokenId: "0",
  quoteTokenAddress: "quote",
  quoteTokenId: "0",
  currencyKey: "USD",
  tickSize: "100000",
  quantityTickSize: "10000",
  minBuyOrderAmount: "1",
  minSellOrderAmount: "1",
  minBuyOrderValue: "1",
  minSellOrderValue: "1",
};
const asset = {
  address: "base",
  metadata: { symbol: "RWA" },
  orderbook: {},
} as AssetType;

beforeEach(() => {
  mocks.userAddress = "wallet";
  mocks.walletProvider = "mavryk_extension";
  mocks.isDirectEnabled = true;
  mocks.method = "mvrk";
  mocks.execution = {};
  mocks.credits = {};
  mocks.toolkit = {};
  mocks.openConnectWallet.mockReset();
  vi.clearAllMocks();
  vi.useFakeTimers();
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  mocks.balances = { base: "0.966666", quote: "29" };
  mocks.estimateBuy.mockResolvedValue({ actionSuccess: false });
  mocks.estimateSell.mockResolvedValue({ actionSuccess: false });
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
});
function render(
  side: typeof BUY | typeof SELL,
  overrides: Partial<OrderbookExecutionConfig> = {}
) {
  act(() =>
    root.render(
      <BuySellContent
        asset={asset}
        orderbookConfig={{ ...config, ...overrides }}
        orderType={side}
        setOrderType={vi.fn()}
        isOrderBookOpen={false}
        setIsOrderBookOpen={vi.fn()}
        onRetryConfig={vi.fn()}
      />
    )
  );
}
function input(label: string) {
  return container.querySelector<HTMLInputElement>(`[aria-label="${label}"]`)!;
}
function change(label: string, value: string) {
  act(() => {
    input(label).value = value;
    input(label).dispatchEvent(new Event("input", { bubbles: true }));
  });
}
async function estimate() {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(500);
  });
}
function submit() {
  const button = container.querySelector<HTMLButtonElement>("[data-submit]")!;
  act(() => button.click());
  return button;
}

describe.each([BUY, SELL] as const)("Market %s form", (side) => {
  it("connects the wallet from the main action with empty inputs", () => {
    mocks.userAddress = "";
    render(side);
    const button = submit();
    expect(button.textContent).toBe("Connect Wallet");
    expect(button.disabled).toBe(false);
    // Opens the sign-in modal (Mavryk Wallet or email wallet)
    expect(mocks.openConnectWallet).toHaveBeenCalledOnce();
    expect(mocks.buy).not.toHaveBeenCalled();
    expect(mocks.sell).not.toHaveBeenCalled();
  });

  it("shows fees plus storage burn, and no fee after a failed estimate", async () => {
    const estimateMock = side === BUY ? mocks.estimateBuy : mocks.estimateSell;
    estimateMock.mockResolvedValueOnce({
      actionSuccess: true,
      data: {
        totalSuggestedFeeMutez: 444,
        totalCost: 1154,
        batchOperations: [
          { suggestedFeeMumav: 400, burnFeeMumav: 0 },
          { suggestedFeeMumav: 44, burnFeeMumav: 0 },
        ],
      },
    });
    render(side);
    change("Pay with", side === BUY ? "29" : "0.96");
    await estimate();
    expect(container.querySelector("[data-gas-fee]")?.textContent).toBe(
      "0.000444"
    );
    change("Pay with", side === BUY ? "28" : "0.95");
    await estimate();
    // Unavailable, not free
    expect(container.querySelector("[data-gas-fee]")?.textContent).toBe("-");
  });
  it.each([
    ["10000", "960000", "0.96", "28.8"],
    ["100", "966600", "0.9666", "28.998"],
  ])(
    "shares quantity for direct-input preview, estimate and submission at tick %s",
    async (tick, atoms, quantity, consideration) => {
      render(side, { quantityTickSize: tick });
      change("Pay with", side === BUY ? "29" : "0.966666");
      expect(input("Receive").value).toBe(
        side === BUY ? quantity : consideration
      );
      expect(container.querySelector("[data-total]")?.textContent).toBe(
        consideration
      );
      await estimate();
      expect(
        side === BUY ? mocks.estimateBuy : mocks.estimateSell
      ).toHaveBeenLastCalledWith(
        expect.objectContaining({
          rwaTokenAmount: atoms,
          quantityTickSizeAtoms: tick,
        })
      );
      expect(submit().disabled).toBe(false);
      expect(side === BUY ? mocks.buy : mocks.sell).toHaveBeenLastCalledWith(
        expect.objectContaining({
          rwaTokenAmount: atoms,
          quantityTickSizeAtoms: tick,
        })
      );
      // The Buy input remains the budget, while the summary uses estimated spend.
      if (side === BUY) expect(input("Pay with").value).toBe("29");
    }
  );
  it("aligns editable receive input", async () => {
    render(side);
    change("Receive", side === BUY ? "0.966666" : "29");
    await estimate();
    submit();
    expect(side === BUY ? mocks.buy : mocks.sell).toHaveBeenCalledWith(
      expect.objectContaining({ rwaTokenAmount: "960000" })
    );
  });
  it.each([50, 100])(
    "aligns %s%% of the available balance downward",
    async (percent) => {
      render(side);
      act(() =>
        Array.from(container.querySelectorAll("button"))
          .find((button) => button.textContent === `${percent}%`)!
          .click()
      );
      await estimate();
      submit();
      expect(side === BUY ? mocks.buy : mocks.sell).toHaveBeenCalledWith(
        expect.objectContaining({
          rwaTokenAmount: percent === 100 ? "960000" : "480000",
        })
      );
    }
  );
  it.each([
    ["below one tick", {}, "0.001"],
    [
      "post-rounding amount minimum",
      { minBuyOrderAmount: "965000", minSellOrderAmount: "965000" },
      undefined,
    ],
    [
      "post-rounding value minimum",
      { minBuyOrderValue: "28900000", minSellOrderValue: "28900000" },
      undefined,
    ],
    ["invalid quantity tick", { quantityTickSize: "0" }, undefined],
    ["unavailable quantity tick", { quantityTickSize: undefined }, undefined],
    ["exceeds balance", {}, "100"],
  ] as const)(
    "blocks estimation and submission: %s",
    async (_label, overrides, amount) => {
      render(side, overrides);
      change("Pay with", amount ?? (side === BUY ? "29" : "0.966666"));
      await estimate();
      expect(submit().disabled).toBe(true);
      expect(mocks.estimateBuy).not.toHaveBeenCalled();
      expect(mocks.estimateSell).not.toHaveBeenCalled();
      expect(mocks.buy).not.toHaveBeenCalled();
      expect(mocks.sell).not.toHaveBeenCalled();
    }
  );
});

describe.each([BUY, SELL] as const)("Limit %s form", (side) => {
  it("connects the wallet from the main action with empty inputs", () => {
    mocks.userAddress = "";
    renderLimit();
    const button = submit();
    expect(button.textContent).toBe("Connect Wallet");
    expect(button.disabled).toBe(false);
    // Opens the sign-in modal (Mavryk Wallet or email wallet)
    expect(mocks.openConnectWallet).toHaveBeenCalledOnce();
    expect(mocks.buy).not.toHaveBeenCalled();
    expect(mocks.sell).not.toHaveBeenCalled();
  });

  function renderLimit(overrides: Partial<OrderbookExecutionConfig> = {}) {
    render(side, overrides);
    act(() =>
      Array.from(container.querySelectorAll("button"))
        .find((button) => button.textContent === "Limit")!
        .click()
    );
    change("Limit Price", "30");
  }
  it.each([
    ["10000", "0.966666", "960000", "28.8"],
    ["100", "0.966666", "966600", "28.998"],
    ["10000", "0.95", "950000", "28.5"],
    ["100", "0.95", "950000", "28.5"],
  ])(
    "aligns direct quantities at tick %s: %s",
    async (tick, amount, atoms, total) => {
      renderLimit({ quantityTickSize: tick });
      change("Amount", amount);
      expect(input("Total").value).toBe(total);
      expect(container.querySelector("[data-total]")?.textContent).toBe(total);
      await estimate();
      expect(
        side === BUY ? mocks.estimateBuy : mocks.estimateSell
      ).toHaveBeenLastCalledWith(
        expect.objectContaining({
          rwaTokenAmount: atoms,
          isMarketOrder: false,
          pricePerRwaToken: "30000000",
        })
      );
      expect(submit().disabled).toBe(false);
      expect(side === BUY ? mocks.buy : mocks.sell).toHaveBeenLastCalledWith(
        expect.objectContaining({ rwaTokenAmount: atoms, isMarketOrder: false })
      );
    }
  );
  it.each([50, 100])("aligns %s%% balance selection", async (percent) => {
    renderLimit();
    act(() =>
      Array.from(container.querySelectorAll("button"))
        .find((button) => button.textContent === `${percent}%`)!
        .click()
    );
    await estimate();
    expect(submit().disabled).toBe(false);
    expect(side === BUY ? mocks.buy : mocks.sell).toHaveBeenLastCalledWith(
      expect.objectContaining({
        rwaTokenAmount: percent === 100 ? "960000" : "480000",
      })
    );
  });
  it.each([
    ["below tick", {}, "0.001"],
    [
      "amount minimum",
      { minBuyOrderAmount: "965000", minSellOrderAmount: "965000" },
      "0.966666",
    ],
    [
      "value minimum",
      { minBuyOrderValue: "28900000", minSellOrderValue: "28900000" },
      "0.966666",
    ],
    ["missing tick", { quantityTickSize: undefined }, "0.966666"],
    ["invalid tick", { quantityTickSize: "0" }, "0.966666"],
    ["balance exceeded", {}, "2"],
  ] as const)(
    "blocks estimation and submission: %s",
    async (_label, overrides, amount) => {
      renderLimit(overrides);
      change("Amount", amount);
      await estimate();
      expect(submit().disabled).toBe(true);
      expect(mocks.estimateBuy).not.toHaveBeenCalled();
      expect(mocks.estimateSell).not.toHaveBeenCalled();
      expect(mocks.buy).not.toHaveBeenCalled();
      expect(mocks.sell).not.toHaveBeenCalled();
    }
  );
  it("preserves price tick rejection", async () => {
    renderLimit();
    change("Amount", "0.96");
    change("Limit Price", "30.01");
    await estimate();
    expect(submit().disabled).toBe(true);
    expect(mocks.estimateBuy).not.toHaveBeenCalled();
    expect(mocks.estimateSell).not.toHaveBeenCalled();
  });
});

describe("Network fee for email wallets", () => {
  const estimateWithFee = (feeMumav: number, burnMumav = 0) =>
    mocks.estimateBuy.mockResolvedValue({
      actionSuccess: true,
      data: {
        batchOperations: [
          { suggestedFeeMumav: feeMumav, burnFeeMumav: burnMumav },
        ],
      },
    });
  const withMvrkBalance = (mumav: number) => {
    mocks.walletProvider = "dynamic";
    mocks.toolkit = {
      mv: { getBalance: vi.fn(async () => new BigNumber(mumav)) },
      wallet: { pkh: vi.fn(async () => "mv1email") },
    };
  };
  const text = () => container.textContent ?? "";

  it("waits for the fee before the email wallet can trade", async () => {
    withMvrkBalance(1_000_000);
    estimateWithFee(1_000);
    render(BUY);
    change("Pay with", "29");

    // A loader on the button, not an "Order Cannot Be Submitted" alert
    expect(submit().textContent).toBe("Estimating fee…");
    expect(text()).not.toContain("Order Cannot Be Submitted");
    expect(submit().disabled).toBe(true);
    expect(mocks.buy).not.toHaveBeenCalled();
  });

  it("blocks trading without enough MVRK for fee and burn", async () => {
    withMvrkBalance(1_000);
    estimateWithFee(1_000, 500);
    render(BUY);
    change("Pay with", "29");
    await estimate();

    expect(text()).toContain(
      "Not enough MVRK for the network fee: 0.001500 MVRK needed, 0.001000 available."
    );
    expect(submit().disabled).toBe(true);
    expect(mocks.buy).not.toHaveBeenCalled();
  });

  it("blocks trading when the fee cannot be estimated", async () => {
    withMvrkBalance(1_000_000);
    render(BUY);
    change("Pay with", "29");
    await estimate();

    expect(text()).toContain("Couldn't estimate the network fee. Try again.");
    expect(submit().disabled).toBe(true);
  });

  it("does not estimate again when only the polled orderbook object changes", async () => {
    withMvrkBalance(1_000_000);
    render(BUY);
    change("Pay with", "29");
    await estimate();
    expect(mocks.estimateBuy).toHaveBeenCalledOnce();
    expect(text()).toContain("Couldn't estimate the network fee. Try again.");

    // Polls and re-renders bring new depth and config objects, same values
    mocks.pollDepth();
    render(BUY);
    await estimate();
    mocks.pollDepth();
    render(BUY);
    await estimate();

    expect(mocks.estimateBuy).toHaveBeenCalledOnce();
  });

  it("asks to add MVRK when an empty wallet cannot be estimated", async () => {
    // A node cannot simulate an operation from an account with 0 MVRK
    withMvrkBalance(0);
    render(BUY);
    change("Pay with", "29");
    await estimate();

    expect(text()).toContain(
      "You need MVRK to pay the network fee. Your wallet has 0 MVRK"
    );
    expect(submit().disabled).toBe(true);
  });

  it("trades with the shown fee as the approved budget", async () => {
    withMvrkBalance(1_000_000);
    estimateWithFee(1_000, 500);
    render(BUY);
    change("Pay with", "29");
    await estimate();

    expect(submit().disabled).toBe(false);
    expect(mocks.buy).toHaveBeenCalledOnce();
    expect(mocks.lastActionOptions?.getExecutionOverrides?.()).toEqual({
      approvedNetworkCostMumav: "1500",
    });
  });

  it("says the action is unavailable before any fee message while it is gated", async () => {
    withMvrkBalance(1_000);
    estimateWithFee(1_000, 500);
    mocks.isDirectEnabled = false;
    render(BUY);
    change("Pay with", "29");
    await estimate();

    expect(text()).toContain("Not available for email wallets yet.");
    expect(text()).not.toContain("Not enough MVRK");
    expect(submit().disabled).toBe(true);
  });

  it("leaves Mavryk Wallet without these checks: the extension reviews fees", async () => {
    render(BUY);
    change("Pay with", "29");
    await estimate();

    expect(text()).not.toContain("network fee");
    expect(submit().disabled).toBe(false);
  });
});

describe("Gas Credits", () => {
  const text = () => container.textContent ?? "";
  const gasLabel = () =>
    container.querySelector("[data-gas-label]")?.textContent;
  const notice = (kind: string, reason: string) => ({
    kind,
    reason,
    message: reason,
  });

  const relayConfig = (isCharged: boolean) => ({
    state: "ready",
    config: {
      enabled: true,
      contracts: [],
      gaslessThresholdMumav: "0",
      fee: isCharged
        ? {
            enabled: true,
            decimals: 6,
            feeSchedule: {
              permitPlaceBuyOrder: "1000000",
              permitPlaceSellOrder: "1000000",
            },
          }
        : { enabled: false },
    },
  });

  beforeEach(() => {
    mocks.method = "gasless";
    // An email wallet without MVRK, whose MVRK trading is not enabled
    mocks.walletProvider = "dynamic";
    mocks.isDirectEnabled = false;
    mocks.execution = { relayConfig: relayConfig(false) };
  });

  it.each([BUY, SELL] as const)(
    "places a %s order without MVRK or a fee estimate",
    async (side) => {
      render(side);
      change("Pay with", side === BUY ? "29" : "0.96");
      await estimate();

      expect(submit().disabled).toBe(false);
      expect(mocks.gasless).toHaveBeenCalledWith(
        expect.objectContaining({
          kind: side === BUY ? "place_buy_order" : "place_sell_order",
          book: expect.objectContaining({ address: "book" }),
          order: expect.objectContaining({
            rwaTokenAmount: "960000",
            isMarketOrder: true,
          }),
        })
      );
      expect(mocks.estimateBuy).not.toHaveBeenCalled();
      expect(mocks.estimateSell).not.toHaveBeenCalled();
      expect(mocks.buy).not.toHaveBeenCalled();
      expect(mocks.sell).not.toHaveBeenCalled();
      expect(gasLabel()).toBe("Sponsored");
    }
  );

  it("names the charge once the backend charges for orders", () => {
    mocks.execution = { relayConfig: relayConfig(true) };
    render(BUY);
    expect(gasLabel()).toBe("1 Gas Credit");
  });

  const addCreditsButton = () =>
    Array.from(container.querySelectorAll("button")).find(
      (button) => button.textContent === "Add Gas Credits"
    );

  it("warns about a low balance without blocking the order", () => {
    mocks.execution = { relayConfig: relayConfig(true) };
    mocks.credits = { summary: { tone: "low" } };
    render(BUY);
    change("Pay with", "29");
    expect(text()).toContain("Running low on Gas Credits.");
    act(() => addCreditsButton()!.click());
    expect(container.querySelector("[data-add-credits]")).not.toBeNull();
    expect(submit().disabled).toBe(false);
  });

  it("blocks an order without Credits and offers to add them", () => {
    mocks.execution = { relayConfig: relayConfig(true) };
    mocks.credits = { summary: { tone: "empty" } };
    render(BUY);
    change("Pay with", "29");
    expect(text()).toContain("out of Gas Credits");
    expect(addCreditsButton()).toBeDefined();
    expect(submit().disabled).toBe(true);
    expect(mocks.gasless).not.toHaveBeenCalled();
  });

  it("needs no Credits while orders are sponsored", () => {
    mocks.credits = { summary: { tone: "empty" } };
    render(BUY);
    change("Pay with", "29");
    expect(submit().disabled).toBe(false);
  });

  it("keeps the same input key while only the orderbook moves", () => {
    render(BUY);
    change("Pay with", "29");
    const key = mocks.executionOptions!.inputKey;
    mocks.pollDepth();
    render(BUY);
    expect(mocks.executionOptions!.inputKey).toBe(key);
    change("Pay with", "28");
    expect(mocks.executionOptions!.inputKey).not.toBe(key);
  });

  it("waits with a loader while settings load", () => {
    mocks.method = null;
    mocks.execution = { isWaiting: true };
    render(BUY);
    expect(submit().textContent).not.toContain("…");
    change("Pay with", "29");
    expect(submit().disabled).toBe(true);
    expect(mocks.gasless).not.toHaveBeenCalled();
    expect(mocks.buy).not.toHaveBeenCalled();
    expect(mocks.estimateBuy).not.toHaveBeenCalled();
  });

  it("blocks the order with a way to MVRK when gasless is unavailable", () => {
    mocks.execution = {
      unavailable: notice("unavailable", "Gas Station is turned off."),
    };
    render(BUY);
    change("Pay with", "29");
    expect(submit().disabled).toBe(true);
    expect(text()).toContain("Gas Station is turned off.");
    expect(container.querySelector("a")?.getAttribute("href")).toBe(
      "/portfolio/wallet"
    );
  });

  it("shows a failure and lets the user submit again", () => {
    mocks.execution = { failure: notice("unavailable", "Limit reached.") };
    render(BUY);
    change("Pay with", "29");
    expect(text()).toContain("Limit reached.");
    expect(submit().disabled).toBe(false);
    expect(mocks.gasless).toHaveBeenCalledOnce();
  });

  it("clears the form after a confirmed order", () => {
    render(BUY);
    change("Pay with", "29");
    act(() => mocks.executionOptions!.onConfirmed());
    expect(input("Pay with").value).toBe("");
  });
});
