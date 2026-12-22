import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import { RTransactionWidgetHost } from "./RTransactionWidgetHost";
import { RTransactionWidget } from "./RTransactionWidget";
import { toTransactionWidget } from "../../transactionWidget.helpers";
import { deposit, localRecord } from "../../bridgeTransactions.fixtures";

/** The success card links to the asset list. */
const withRouter = (children: ReactNode) =>
  createElement(MemoryRouter, null, children);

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
  expect(
    renderToStaticMarkup(withRouter(createElement(RTransactionWidgetHost)))
  ).toBe("");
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
  const html = renderToStaticMarkup(
    withRouter(createElement(RTransactionWidgetHost))
  );
  expect(html.match(/aria-label="Bridge transaction"/g)).toHaveLength(2);
  expect(html).toContain("12345678901234567890.123456789012345678");
  expect(html).toContain("Token amount");
  expect(html).toContain("Deposit in progress");
  expect(html).toContain("Deposit Complete");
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
    withRouter(
      createElement(RTransactionWidget, {
        amount: "10",
        state: { status: "progress", step: 2 },
      })
    )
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
  const html = renderToStaticMarkup(
    withRouter(createElement(RTransactionWidgetHost))
  );
  // Progress copy stays off the card (Figma 9050:52035): titles and steps only.
  expect(html).toContain("Waiting for the bridge");
  expect(html).toContain("Sending To Mavryk");
  expect(html).not.toContain("12 source confirmations");
  expect(html).not.toContain("Validators sign");
  expect(html).toContain("Depositing 12345678901234567890 raw units");
  // The widget no longer links the source transaction (a640ba48).
  expect(html).toContain('data-status="waiting"');
  expect(html).not.toContain("Deposit Complete");
});
