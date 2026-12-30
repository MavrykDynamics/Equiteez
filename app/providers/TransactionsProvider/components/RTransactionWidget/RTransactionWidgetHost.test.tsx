import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import { RTransactionWidgetHost } from "./RTransactionWidgetHost";
import { RTransactionWidget } from "./RTransactionWidget";
import { toTransactionWidget } from "../../transactionWidget.helpers";
import { deposit, localRecord } from "../../bridgeTransactions.fixtures";

const mocks = vi.hoisted(() => ({ context: {} as Record<string, unknown> }));
vi.mock("../../TransactionWidgetProvider", () => ({
  useTransactionWidget: () => mocks.context,
}));
vi.mock("~/lib/atoms/RIcon", () => ({ RIcon: () => null }));
vi.mock("~/lib/molecules/HashChip", () => ({
  HashChip: ({ hash }: { hash: string }) => createElement("button", null, hash),
}));
vi.mock("~/lib/atoms/Money", () => ({
  default: ({ children }: { children: ReactNode }) =>
    createElement("span", null, children),
}));
beforeEach(() => {
  mocks.context = {
    models: [],
    visibleModels: [],
    isOpen: false,
    setIsOpen: vi.fn(),
    showDeposits: vi.fn(),
    dismiss: vi.fn(),
    refresh: vi.fn(),
    storageError: null,
    reconciliationError: null,
  };
});
it("renders no preview or empty panel", () => {
  expect(renderToStaticMarkup(createElement(RTransactionWidgetHost))).toBe("");
});
it("renders concurrent cards, exact non-fiat quantities without surrounding controls or recovery text without effects", () => {
  const models = [
    toTransactionWidget({
      ...localRecord(),
      backend: deposit({
        status: "executed",
        amount: "12345678901234567890.123456789012345678",
        token: "USD",
      }),
      verification: "verified",
    })!,
    toTransactionWidget({
      ...localRecord("second"),
      backend: deposit({
        status: "stalled",
        log_index: 2,
        reason: "<script>unsafe()</script>",
      }),
      verification: "verified",
    })!,
  ];
  mocks.context = {
    ...mocks.context,
    models,
    visibleModels: models,
    isOpen: true,
    storageError: "Recovery storage unavailable",
  };
  const html = renderToStaticMarkup(createElement(RTransactionWidgetHost));
  expect(html.match(/aria-label="Bridge transaction"/g)).toHaveLength(2);
  expect(html).toContain("12,345,678,901,234,567,890.123456789012345678");
  expect(html).toContain("Token amount");
  expect(html).toContain("Deposit in progress");
  expect(html).toContain("Deposit Received");
  expect(html).toContain("is in your Equiteez wallet.");
  expect(html).toContain("Deposit delayed");
  expect(html).toContain("&lt;script&gt;");
  expect(html).not.toContain("<script>");
  for (const copy of [
    "Refresh status",
    "Show deposits",
    "Hide deposits",
    "Dismiss",
    "Cancel",
    "Recovery storage unavailable",
  ])
    expect(html).not.toContain(copy);
  expect(html).not.toContain('role="tablist"');
  expect(mocks.context.refresh).not.toHaveBeenCalled();
  expect(mocks.context.dismiss).not.toHaveBeenCalled();
});
it("retains status announcements and legacy fiat props", () => {
  const html = renderToStaticMarkup(
    createElement(RTransactionWidget, {
      amount: "10",
      state: { status: "progress", step: 2 },
    })
  );
  expect(html).toContain('aria-live="polite"');
  expect(html).toContain('aria-current="step"');
  expect(html).toContain("USD");
});

it("renders bridge targets, unknown signer thresholds and raw units through the host", () => {
  const models = [
    toTransactionWidget({
      ...localRecord(),
      verification: "verified",
      backend: deposit({ amount_raw: "12345678901234567890", decimals: null }),
    })!,
    toTransactionWidget({
      ...localRecord("signing"),
      verification: "verified",
      backend: deposit({ status: "signing", signer_count: 1, log_index: 2 }),
    })!,
    toTransactionWidget(
      {
        ...localRecord("waiting"),
        progress: { step: "lock", status: "confirmed" },
      },
      { lastCheckedAt: 1 }
    )!,
  ];
  mocks.context = {
    ...mocks.context,
    models,
    visibleModels: models,
    isOpen: true,
  };
  const html = renderToStaticMarkup(createElement(RTransactionWidgetHost));
  // Progress copy stays off the card (Figma 9050:52035): titles and steps only.
  expect(html).toContain("Waiting for the bridge");
  expect(html).toContain("Coming To Your Equiteez Wallet: in progress");
  expect(html).toContain("Arriving on Mavryk…");
  expect(html).not.toContain("12 source confirmations");
  expect(html).not.toContain("Validators sign");
  expect(html).toContain("Depositing 12,345,678,901,234,567,890 raw units");
  // The widget no longer links the source transaction (a640ba48).
  expect(html).toContain('data-status="waiting"');
  expect(html).not.toContain("Deposit Received");
});

it("names the received token and offers to dismiss a finished deposit", () => {
  const model = toTransactionWidget({
    ...localRecord(),
    backend: deposit({ status: "executed" }),
    verification: "verified",
  })!;
  mocks.context = {
    ...mocks.context,
    isOpen: true,
    visibleModels: [
      // The bridge locks USDT and mints wUSDT 1:1.
      { ...model, amount: "25", symbol: "USDT", isTerminal: true },
      {
        ...model,
        kind: "intent",
        operationId: "intent:1",
        backendId: undefined,
        presentationId: undefined,
        amount: "24.92",
        symbol: "wUSDT",
        isAmountEstimate: true,
        isTerminal: false,
        state: { status: "progress", step: 2 },
      },
    ],
  };
  const html = renderToStaticMarkup(createElement(RTransactionWidgetHost));
  expect(html).toContain("25 wUSDT is in your Equiteez wallet.");
  expect(html).not.toContain("25 USDT");
  expect(html).toContain("Depositing ≈ 24.92 wUSDT");
  expect(html).toContain("Routing through NEAR Intents…");
  expect(html.match(/aria-label="Dismiss transaction"/g)).toHaveLength(1);
});

it("says the design's sentence on arrival, with or without an exact amount", () => {
  const model = toTransactionWidget({
    ...localRecord(),
    backend: deposit({ status: "executed" }),
    verification: "verified",
  })!;
  const received = {
    ...model,
    kind: "intent" as const,
    backendId: undefined,
    presentationId: undefined,
    symbol: "wUSDT",
    isTerminal: true,
    state: {
      status: "success" as const,
      description: "wUSDT is in your Equiteez wallet.",
    },
  };
  mocks.context = {
    ...mocks.context,
    isOpen: true,
    visibleModels: [
      { ...received, operationId: "intent:1", amount: "4999.946" },
      {
        ...received,
        operationId: "intent:2",
        amount: "1000.5",
        isAmountEstimate: true,
      },
      { ...received, operationId: "intent:3", amount: null },
    ],
  };
  const html = renderToStaticMarkup(createElement(RTransactionWidgetHost));
  expect(html).toContain(">4,999.946 wUSDT is in your Equiteez wallet.<");
  expect(html).toContain(">≈ 1,000.5 wUSDT is in your Equiteez wallet.<");
  expect(html).toContain(">wUSDT is in your Equiteez wallet.<");
});
