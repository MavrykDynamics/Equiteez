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

/** The text shown, without tags: addresses and labels span elements. */
const toText = (html: string) =>
  html.replace(/<[^>]+>/g, "").replace(/&#x27;/g, "'");

describe("IntentsQuoteView", () => {
  it("reviews the request with the accepted minimum before anything is sent", () => {
    const html = render({ ...base, phase: "review" });
    const text = toText(html);
    expect(text).toContain("Review Deposit");
    expect(text).toContain("You deposit25.00 USDC");
    expect(text).toContain("You get≈ 24.92 wUSDT");
    expect(text).toContain("You get at least24.60 wUSDT");
    expect(text).toContain("FromAny wallet or exchange");
    // Network, fee and price protection stay behind "Show Details".
    expect(html).toContain("Show Details");
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain(">Base<");
    expect(html).not.toContain("0.004 USDT0");
    expect(html).not.toContain("Price protection");
    expect(html).toContain("Get Deposit Address");
    expect(html).not.toContain("data-qr");
    expect(html).not.toContain("Send funds");
  });

  it("counts down how long the rate is held", () => {
    const expiresAt = Date.parse(base.preview.expiresAt);
    const view = (at: number) =>
      renderToString(
        <IntentsQuoteView
          review={{ ...base, phase: "review" }}
          record={undefined}
          operationView={null}
          now={at}
          error={null}
          onConfirm={vi.fn()}
          onBack={vi.fn()}
          onClose={vi.fn()}
        />
      );
    const held = view(expiresAt - 25_000);
    expect(held).toContain("Rate held for you");
    expect(held).toContain("0:25");
    expect(held).not.toContain("data-ending");
    expect(held).not.toContain("Almost out of time");
    const ending = view(expiresAt - 5_000);
    expect(ending).toContain("data-ending");
    expect(ending).toContain("Almost out of time");
    const expired = view(expiresAt + 1_000);
    expect(expired).toContain("Rate expired");
    expect(expired).toContain("Confirm to refresh it.");
  });

  it("promises no amount or time while a new price is loading", () => {
    const html = renderToString(
      <IntentsQuoteView
        review={{ ...base, phase: "review" }}
        record={undefined}
        operationView={null}
        now={now}
        error={null}
        isRepricing
        onConfirm={vi.fn()}
        onBack={vi.fn()}
        onClose={vi.fn()}
      />
    );
    expect(html).toContain("Refreshing the rate");
    expect(html).toContain("Refreshing The Rate…");
    expect(html).not.toContain("Rate held for you");
    expect(html).not.toContain('role="timer"');
    expect(html).not.toContain("Get Deposit Address");
  });

  it("shows the wallet that sends and confirms the deposit itself", () => {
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
    expect(html).not.toContain("Get Deposit Address");
    expect(toText(html)).toContain(`From${fixtureSource}`);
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
          walletName="MetaMask"
          fundingSlot={<button>Send funds</button>}
          {...props}
        />
      ).replace(/<!-- -->/g, "");

    const prompting = view({ isFunding: true });
    expect(prompting).toContain("Confirm In Your Wallet");
    expect(prompting).toMatch(
      /<button[^>]*disabled=""[^>]*>(?:(?!<\/button>).)*Confirm In Your Wallet…/
    );
    expect(prompting).not.toContain("Confirm Deposit");
    // The request is with the wallet: no way back from here.
    expect(prompting).not.toContain('aria-label="Back"');
    expect(prompting).not.toContain("data-qr");
    expect(prompting).not.toContain("Send funds");

    const rejected = view({
      record: { ...sending, fundingState: "rejected" },
      fundingError: "You rejected the request in your wallet.",
    });
    expect(rejected).toContain(
      "You rejected the request in MetaMask. Nothing was sent."
    );
    expect(rejected).toContain(">Try Again<");
    // Back leads to the form, where another way to pay can be chosen.
    expect(rejected).toContain('aria-label="Back"');
    expect(rejected).not.toContain("data-qr");
  });

  it("waits for the quote without a funding action", () => {
    const html = render(
      { ...base, phase: "operation" },
      { status: "preparing" }
    );
    expect(html).toContain("Preparing Your Deposit Address…");
    // No timer yet, so the text doesn't mention one.
    expect(html).not.toContain("Confirm before the timer ends");
    expect(html).not.toContain("Send funds");
    expect(html).not.toContain("Get Deposit Address");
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
    const text = toText(html);
    expect(text).toContain("Send From External Wallet");
    expect(text).toContain("Your USDC deposit address on Base");
    expect(text).toContain("Send exactly25.00 USDC");
    expect(text).toContain("Send exactly 25.00 USDC in one transfer.");
    expect(text).toContain("If an exchange takes its fee from the amount");
    expect(text).toContain("Only send USDC on Base to this address.");
    expect(html).toContain(fixtureDeposit);
    expect(html).toContain(`data-qr="${fixtureDeposit}"`);
    // The forwarder is informational and never shown as a target.
    expect(text).not.toContain("0x3333333333333333333333333333333333333333");
    expect(text).toContain("You get≈ 24.92 wUSDT");
    expect(text).toContain("You get at least24.67 wUSDT");
    expect(text).toContain("Send within1:05");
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
    expect(html).toContain("Include the memo, or the deposit can");
  });

  it("asks to check a refreshed rate", () => {
    const html = renderToString(
      <IntentsQuoteView
        review={{ ...base, phase: "review" }}
        record={undefined}
        operationView={null}
        now={now}
        error={null}
        isRateChanged
        onConfirm={vi.fn()}
        onBack={vi.fn()}
        onClose={vi.fn()}
      />
    );
    expect(html).toContain("The rate refreshed. Check the new amount");
  });

  it("surfaces errors with the support request ID", () => {
    expect(
      render({ ...base, phase: "review" }, null, "Busy (Request ID: req-1)")
    ).toContain("Request ID: req-1");
  });
});
