// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { OpenOrderItemType } from "~/lib/apis/rwa/orders/orders.types";

type ExecutionOptions = {
  request: unknown;
  inputKey: string;
  isActive: boolean;
  invokeDirect: () => Promise<void>;
  onConfirmed: () => void;
};
const mocks = vi.hoisted(() => ({
  method: "gasless" as "gasless" | "mvrk" | null,
  execution: {} as Record<string, unknown>,
  options: undefined as ExecutionOptions | undefined,
  gasless: vi.fn(),
  direct: vi.fn(),
  invalidate: vi.fn(),
  isDirectEnabled: false,
}));

vi.mock("./useOrderbookExecution", () => ({
  useOrderbookExecution: (options: ExecutionOptions) => {
    mocks.options = options;
    return {
      isBusy: false,
      isWaiting: false,
      unavailable: null,
      blocker: undefined,
      execute: () =>
        mocks.method === "mvrk"
          ? options.invokeDirect()
          : mocks.gasless(options.request),
      ...mocks.execution,
    };
  },
}));
vi.mock("~/contracts/hooks/useContractAction", () => ({
  useContractAction: (
    _action: unknown,
    _args: unknown,
    _popup: unknown,
    _toasts: unknown,
    { action }: { action: string }
  ) => ({ invokeAction: () => mocks.direct(action), status: "idle" }),
}));
vi.mock("~/contracts/orderbook.contract", () => ({
  orderbookCancelOrder: vi.fn(),
  orderbookProcessRefund: vi.fn(),
}));
vi.mock("~/lib/apis/rwa/freshness", () => ({
  FreshnessSource: { Orderbook: "orderbook" },
  useFreshQueryInvalidation: () => mocks.invalidate,
}));
vi.mock("~/providers/GasPaymentProvider/GasPaymentProvider", () => ({
  useGasPayment: () => ({ method: mocks.method }),
}));
vi.mock("~/providers/WalletProvider/wallet.provider", () => ({
  useWalletContext: () => ({
    identity: { provider: "dynamic", chainId: "NetXmtMsNf69w1w" },
  }),
}));
vi.mock("~/providers/WalletProvider/dynamic/dynamic.config", () => ({
  isDynamicDirectEnabled: () => mocks.isDirectEnabled,
}));
vi.mock("~/lib/organisms/CustomPopup/CustomPopup", () => ({
  default: ({ children, isOpen }: { children: ReactNode; isOpen: boolean }) =>
    isOpen ? <div data-popup>{children}</div> : null,
}));
vi.mock("app/icons/cross.svg?react", () => ({ default: () => null }));
vi.mock("~/lib/atoms/RIcon", () => ({ RIcon: () => null }));
vi.mock("~/lib/atoms/Money", () => ({ default: () => null }));
vi.mock("@remix-run/react", () => ({
  Link: ({ children, to }: { children: ReactNode; to: string }) => (
    <a href={to}>{children}</a>
  ),
}));

import { CancelOrderPopup } from "~/lib/organisms/CancelOrderPopup/CancelOrderPopup";
import { useOpenOrderAction } from "./useOpenOrderAction";

const openOrder = {
  order_id: "7",
  orderbook_address: "book",
  side: "limit_buy",
  can_cancel: true,
  created_at: "2026-12-17T10:00:00Z",
  amount: 1,
  quote_token: { address: "quote", price_per_token: 1, total: 1 },
} as OpenOrderItemType;

let action: ReturnType<typeof useOpenOrderAction>;
let container: HTMLDivElement;
let root: Root;

function Row({ order }: { order: OpenOrderItemType }) {
  action = useOpenOrderAction({ assetSymbol: "RWA", order });
  return (
    <CancelOrderPopup
      assetSymbol="RWA"
      error={action.popupError}
      isOpen={action.isPopupOpen}
      isSubmitDisabled={action.isSubmitDisabled}
      isSubmitting={action.isSubmitting}
      notice={action.popupNotice}
      onClose={action.handleClosePopup}
      onSubmit={action.handleOrderAction}
      order={order}
      submitLabel={action.popupSubmitLabel}
    />
  );
}
const render = (order = openOrder) =>
  act(async () => root.render(<Row order={order} />));
const open = () => act(async () => action.handleOpenPopup());
const submitButton = () =>
  Array.from(container.querySelectorAll("button")).at(-1)!;
const submit = () => act(async () => submitButton().click());

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.clearAllMocks();
  mocks.method = "gasless";
  mocks.execution = {};
  mocks.isDirectEnabled = false;
  mocks.gasless.mockResolvedValue(undefined);
  mocks.direct.mockResolvedValue(undefined);
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe("Gas Credits", () => {
  it("cancels one order through the relay and closes the popup", async () => {
    await render();
    expect(mocks.options?.isActive).toBe(false);
    await open();
    expect(mocks.options?.isActive).toBe(true);
    await submit();

    expect(mocks.gasless).toHaveBeenCalledWith({
      kind: "cancel_orders",
      orderbookAddress: "book",
      orders: [{ orderbookAddress: "book", orderId: "7", orderType: "BUY" }],
    });
    expect(mocks.direct).not.toHaveBeenCalled();
    expect(action.isPopupOpen).toBe(false);
  });

  it("claims the refund of a closed order", async () => {
    await render({ ...openOrder, side: "limit_sell", can_cancel: false });
    await open();
    await submit();

    expect(mocks.gasless).toHaveBeenCalledWith({
      kind: "process_refund",
      orderbookAddress: "book",
      orders: [{ orderId: "7", orderType: "SELL" }],
    });
  });

  it("stays the same action when the order closes while it is processed", async () => {
    await render();
    const key = mocks.options!.inputKey;
    await render({ ...openOrder, can_cancel: false });
    expect(mocks.options!.inputKey).toBe(key);
  });

  it("refreshes the orders once confirmed", async () => {
    await render();
    await act(async () => mocks.options!.onConfirmed());
    expect(mocks.invalidate).toHaveBeenCalledWith(
      "fetchWalletOpenOrders",
      expect.anything()
    );
  });

  it("shows a loader and takes no second click while processing", async () => {
    mocks.execution = { isBusy: true };
    await render();
    await open();
    expect(submitButton().disabled).toBe(true);
  });

  it("explains in the popup why it cannot be paid with Gas Credits", async () => {
    mocks.execution = {
      unavailable: {
        kind: "unavailable",
        reason: "Gas Station is turned off right now.",
        message: "Gas Station is turned off right now. Try again later.",
      },
    };
    await render();
    await open();
    const alert = container.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain("turned off right now");
    expect(alert?.querySelector("a")).toBeNull();
    expect(submitButton().disabled).toBe(true);
  });
});

describe("MVRK", () => {
  beforeEach(() => {
    mocks.method = "mvrk";
    mocks.isDirectEnabled = true;
  });

  it.each([
    [true, "orderbook.cancel"],
    [false, "orderbook.refund"],
  ])("sends the transaction as before (can cancel: %s)", async (can, name) => {
    await render({ ...openOrder, can_cancel: can });
    await open();
    await submit();

    expect(mocks.direct).toHaveBeenCalledWith(name);
    expect(mocks.gasless).not.toHaveBeenCalled();
  });

  it("keeps the MVRK rollout flag of email wallets", async () => {
    mocks.isDirectEnabled = false;
    await render();
    expect(action.unavailableReason).toBe(
      "Not available for email wallets yet."
    );
  });
});
