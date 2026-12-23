import type { ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type {
  IntentsOperationView,
  IntentsReview,
} from "~/hooks/useIntentsDeposit";
import {
  fixtureDeposit,
  fixtureOperationId,
  fixtureOption,
  fixtureSettlement,
  fixtureSource,
  instructions,
  operation,
  preview,
  record,
  request,
} from "~/lib/intents/intents.fixtures";
import type { IntentOperations } from "~/providers/TransactionsProvider/intentOperations";
import { IntentsQuoteView } from "./IntentsQuoteView";

vi.mock("~/lib/atoms/CopyButton", () => ({
  CopyButton: ({ text }: { text: string }) => <button>{text}</button>,
}));
vi.mock("~/lib/atoms/RTooltip/RTooltip", () => ({
  RTooltip: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("react-qr-code", () => ({
  default: ({ value }: { value: string }) => <svg data-qr={value} />,
}));

const now = Date.parse("2026-11-13T10:08:55.000Z");
const base = {
  key: "k",
  session: {} as IntentOperations,
  option: fixtureOption,
  settlement: fixtureSettlement,
  request: request(),
  preview: preview(),
  localId: "local-1",
};
type QuoteReview = Extract<
  IntentsReview,
  { phase: "review" | "creating" | "operation" }
>;
const saved = record({ operationId: fixtureOperationId, backend: operation() });

const render = (
  review: QuoteReview,
  view: IntentsOperationView | null = null,
  error: string | null = null
) =>
  renderToString(
    <IntentsQuoteView
      review={review}
      record={review.phase === "operation" ? saved : undefined}
      operationView={view}
      now={now}
      error={error}
      onConfirm={vi.fn()}
      onBack={vi.fn()}
      onClose={vi.fn()}
      fundingSlot={<button>Send funds</button>}
    />
  ).replace(/<!-- -->/g, "");

describe("IntentsQuoteView", () => {
  it("reviews the request with the accepted minimum before anything is sent", () => {
    const html = render({ ...base, phase: "review" });
    expect(html).toContain("Review Deposit");
    expect(html).toContain("Receiving");
    expect(html).toContain("25 USDC");
    expect(html).toContain("Minimum Received");
    expect(html).toContain("24.6 wUSDT");
    // The Receiving card shows the estimate; no separate You Receive row.
    expect(html).toContain("24.921 wUSDT");
    expect(html).not.toContain("You Receive");
    // Route, fee and slippage stay behind "Show Details".
    expect(html).toContain("Show Details");
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain(">Base<");
    expect(html).not.toContain("0.004 USDT0");
    expect(html).toContain("Confirm Deposit");
    expect(html).toContain("Nothing is sent yet");
    expect(html).not.toContain("data-qr");
    expect(html).not.toContain("Send funds");
  });

  it("says a connected wallet sends right after Confirm", () => {
    const html = renderToString(
      <IntentsQuoteView
        review={{ ...base, phase: "review", sourceWallet: fixtureSource }}
        record={undefined}
        operationView={null}
        now={now}
        error={null}
        isWalletSend
        onConfirm={vi.fn()}
        onBack={vi.fn()}
        onClose={vi.fn()}
      />
    ).replace(/<!-- -->/g, "");
    expect(html).toContain("Confirm Deposit");
    expect(html).toContain("Transfers are irreversible.");
    expect(html).not.toContain("Nothing is sent yet");
  });

  it("asks the wallet instead of showing the deposit address", () => {
    const sending = record({
      operationId: fixtureOperationId,
      backend: operation(),
      sourceWallet: fixtureSource,
    });
    const view = (props: Partial<Parameters<typeof IntentsQuoteView>[0]>) =>
      renderToString(
        <IntentsQuoteView
          review={{ ...base, phase: "operation", sourceWallet: fixtureSource }}
          record={sending}
          operationView={{ status: "ready" }}
          now={now}
          error={null}
          isWalletSend
          onConfirm={vi.fn()}
          onBack={vi.fn()}
          onClose={vi.fn()}
          onFund={vi.fn()}
          onShowAddress={vi.fn()}
          fundingSlot={<button>Send funds</button>}
          {...props}
        />
      ).replace(/<!-- -->/g, "");

    const prompting = view({ isFunding: true });
    expect(prompting).toContain("Confirm In Your Wallet");
    expect(prompting).toContain("Approve the 25 USDC transfer in your wallet.");
    expect(prompting).not.toContain("data-qr");
    expect(prompting).not.toContain("Send funds");
    expect(prompting).not.toContain("Pay from another wallet");

    const rejected = view({
      record: { ...sending, fundingState: "rejected" },
      fundingError: "You rejected the request in your wallet.",
    });
    expect(rejected).toContain("Transfer not sent");
    expect(rejected).toContain("You rejected the request in your wallet.");
    expect(rejected).toContain(">Confirm Deposit<");
    expect(rejected).toContain("Pay from another wallet");
    expect(rejected).not.toContain("data-qr");
  });

  it("waits for the quote without a funding action", () => {
    const html = render(
      { ...base, phase: "operation" },
      { status: "preparing" }
    );
    expect(html).toContain("Preparing your deposit address");
    expect(html).not.toContain("Send funds");
    expect(html).not.toContain("Confirm Deposit");
  });

  it.each([
    [{ status: "paused" } as const, "temporarily unavailable. Do not send"],
    [
      { status: "mismatch", detail: "amount" } as const,
      "(amount). Do not send anything.",
    ],
  ])("explains %o without a funding action", (view, text) => {
    const html = render({ ...base, phase: "operation" }, view);
    expect(html).toContain(text);
    expect(html).not.toContain("Send funds");
  });

  it("shows the executable quote, deposit address and countdown with the funding action", () => {
    const html = render({ ...base, phase: "operation" }, { status: "ready" });
    expect(html).toContain("Send Your Deposit");
    expect(html).toContain("You Send Exactly");
    expect(html).toContain("Send exactly 25 USDC");
    expect(html).toContain("deducts a withdrawal fee");
    expect(html).toContain("Deposit address");
    expect(html).toContain(fixtureDeposit);
    expect(html).toContain(`data-qr="${fixtureDeposit}"`);
    // The forwarder is informational and never shown as a target.
    expect(html).not.toContain("0x3333333333333333333333333333333333333333");
    expect(html).toContain("≈ 24.921 wUSDT");
    expect(html).toContain("24.671 wUSDT");
    expect(html).toContain("1:05");
    expect(html).toContain(fixtureOperationId);
    expect(html).toContain("Send funds");
    expect(html).not.toContain("Memo");
  });

  it("shows a required memo as prominently as the address", () => {
    const withMemo = record({
      operationId: fixtureOperationId,
      backend: operation({
        fundingInstructions: instructions({ depositMemo: "1029384756" }),
      }),
    });
    const html = renderToString(
      <IntentsQuoteView
        review={{ ...base, phase: "operation" }}
        record={withMemo}
        operationView={{ status: "ready" }}
        now={now}
        error={null}
        onConfirm={vi.fn()}
        onBack={vi.fn()}
        onClose={vi.fn()}
      />
    );
    expect(html).toContain("Memo (required)");
    expect(html).toContain("1029384756");
    expect(html).toContain("Include the memo below");
  });

  it("shows a price update notice", () => {
    const html = renderToString(
      <IntentsQuoteView
        review={{ ...base, phase: "review" }}
        record={undefined}
        operationView={null}
        now={now}
        error={null}
        notice="The price changed."
        onConfirm={vi.fn()}
        onBack={vi.fn()}
        onClose={vi.fn()}
      />
    );
    expect(html).toContain("Price updated");
  });

  it("surfaces errors with the support request ID", () => {
    expect(
      render({ ...base, phase: "review" }, null, "Busy (Request ID: req-1)")
    ).toContain("Request ID: req-1");
  });
});
