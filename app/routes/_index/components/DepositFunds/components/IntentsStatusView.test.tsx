import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { IntentOperation } from "~/lib/apis/intents";
import type { IntentRecord } from "~/lib/intents/intentOperation";
import {
  fixtureOperationId,
  fixtureWrapHash,
  operation,
  record as fixtureRecord,
  wrappedOperation,
} from "~/lib/intents/intents.fixtures";
import { toIntentWidget } from "~/providers/TransactionsProvider/intentWidget";
import { IntentsStatusView } from "./IntentsStatusView";

vi.mock("~/lib/atoms/RIcon", () => ({ RIcon: () => null }));
vi.mock("~/lib/atoms/CopyButton", () => ({
  CopyButton: ({ text }: { text: string }) => <button>{text}</button>,
}));
vi.mock("~/lib/molecules/HashChip", () => ({
  HashChip: ({ hash }: { hash: string }) => <span>{hash}</span>,
}));

const funding = `0x${"a".repeat(64)}` as const;
const delivery = `0x${"d".repeat(64)}` as const;

function record(backend: IntentOperation): IntentRecord {
  return fixtureRecord({
    operationId: fixtureOperationId,
    fundingState: "confirmed",
    sourceHashes: [funding],
    backend,
  });
}
const render = (backend: IntentOperation) => {
  const item = record(backend);
  return renderToString(
    <IntentsStatusView
      record={item}
      model={toIntentWidget(item)}
      onClose={vi.fn()}
      onExplore={vi.fn()}
    />
  ).replace(/<!-- -->/g, "");
};

describe("IntentsStatusView", () => {
  it("opens the running step's transactions and keeps every identifier separate", () => {
    const html = render({
      ...wrappedOperation("PENDING"),
      phase: "FORWARDING",
    });
    expect(html).toContain("Processing Your Deposit");
    expect(html).toContain("Coming To Your Equiteez Wallet");
    expect(html).toContain("Arriving on Mavryk…");
    // The running step's dropdown is open; completed steps are collapsed.
    expect(html).toContain(
      'aria-label="Coming To Your Equiteez Wallet details"'
    );
    expect(html).toContain(delivery);
    expect(html).toContain("Sponsored forward");
    expect(html).toContain(`${fixtureWrapHash}:3`);
    expect(html).not.toContain('aria-label="Deposit Sent details"');
    expect(html).not.toContain(`basescan.org/tx/${funding}`);
    expect(html).toContain('aria-expanded="false"');
  });

  it("shows the funding transaction while the payment is confirmed", () => {
    const item = fixtureRecord({
      operationId: fixtureOperationId,
      fundingState: "broadcast",
      sourceHashes: [funding],
    });
    const html = renderToString(
      <IntentsStatusView
        record={item}
        model={toIntentWidget(item)}
        onClose={vi.fn()}
        onExplore={vi.fn()}
      />
    ).replace(/<!-- -->/g, "");
    expect(html).toContain('aria-label="Deposit Sent details"');
    expect(html).toContain(`basescan.org/tx/${funding}`);
    expect(html).toContain(fixtureOperationId);
  });

  it("finishes with the received amount and Start Investing", () => {
    const html = render(wrappedOperation("CONFIRMED"));
    expect(html).toContain("Deposit Complete");
    expect(html).toContain("24.921 wUSDT is in your Equiteez wallet");
    expect(html).toContain("Ready to invest");
    expect(html).not.toContain(">In Progress<");
    expect(html).toContain(">Start Investing<");
    expect(html).not.toContain("You can close this window");
    // Every step completed: the dropdowns are closed but still available.
    expect(html).not.toContain("Mavryk mint");
    expect(html).toContain("Deposit Confirmed: Complete. Show details");
  });

  it("marks an arrived amount as an estimate until it is confirmed", () => {
    const item = record(wrappedOperation("PENDING"));
    const arrived: IntentRecord = {
      ...item,
      receipt: "correlated",
      expectedDestinationAmount: "24990000",
    };
    const html = renderToString(
      <IntentsStatusView
        record={arrived}
        model={toIntentWidget(arrived)}
        onClose={vi.fn()}
        onExplore={vi.fn()}
      />
    ).replace(/<!-- -->/g, "");
    expect(html).toContain("Deposit Complete");
    expect(html).toContain("≈ 24.99 wUSDT is in your Equiteez wallet");
  });

  it("can be closed while the operation keeps moving", () => {
    const html = render(
      operation({ phase: "SWAP_IN_PROGRESS", fundingStatus: "OBSERVED" })
    );
    expect(html).toContain("Processing Your Deposit");
    expect(html).toContain("You can close this window");
    expect(html).toContain("Minimize &amp; Explore");
    expect(html).toContain('aria-current="step"');
    expect(html).toContain(">Complete<");
    expect(html).toContain(">In Progress<");
    expect(html).not.toContain(">Close<");
  });

  it("shows a reported refund as an alert and finishes with Done", () => {
    const html = render(
      operation({
        fundingStatus: "OBSERVED",
        providerStatus: "REFUNDED",
        refund: {
          status: "REPORTED",
          amount: "25000000",
          asset:
            "nep141:base-0x833589fcd6edb6e08f4c7c32d4f71b54bda02913.omft.near",
          recipient: "0x1111111111111111111111111111111111111111",
        },
      })
    );
    expect(html).toContain("Deposit Needs Attention");
    expect(html).toContain("Refund reported");
    expect(html).toContain('role="alert"');
    expect(html).toContain(">Close<");
  });
});
