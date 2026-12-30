import { describe, expect, it } from "vitest";

import {
  operation,
  record,
  wrappedOperation,
} from "~/lib/intents/intents.fixtures";
import type { TransactionWidgetModel } from "~/providers/TransactionsProvider/transactionWidget.helpers";
import {
  getBridgeStageLabel,
  getDepositSteps,
  getIntentStageLabel,
} from "./depositSteps";

const model = (state: TransactionWidgetModel["state"]) =>
  ({ state }) as TransactionWidgetModel;
const source = "25.00 USDC on Base";

describe("getDepositSteps", () => {
  it("describes the steps around the running one", () => {
    const steps = getDepositSteps(model({ status: "progress", step: 2 }), {
      source,
      stageLabel: "Arriving on Mavryk…",
    });
    expect(steps.map(({ status }) => status)).toEqual([
      "success",
      "loading",
      "pending",
    ]);
    expect(steps.map(({ description }) => description)).toEqual([
      source,
      "Arriving on Mavryk…",
      "Almost there",
    ]);
  });

  it("keeps the model's own text without a stage name", () => {
    const [step] = getDepositSteps(
      model({ status: "progress", step: 1, description: "Still confirming." }),
      { source, stageLabel: null }
    );
    expect(step.description).toBe("Still confirming.");
  });

  it("completes every step on success", () => {
    const steps = getDepositSteps(model({ status: "success" }), { source });
    expect(steps.every(({ status }) => status === "success")).toBe(true);
    expect(steps[2].description).toBe("Ready to invest");
  });

  it("says received, not sent, for a deposit paid elsewhere", () => {
    const [step] = getDepositSteps(model({ status: "progress", step: 2 }), {
      source,
      isExternal: true,
    });
    expect(step.title).toBe("Deposit Received");
  });
});

describe("stage names", () => {
  const label = (overrides: Parameters<typeof record>[0]) =>
    getIntentStageLabel(record(overrides));

  it("follows the operation's phase", () => {
    // The settlement is NOT_TRACKED until the wrap: that is not unusual.
    expect(
      label({
        backend: operation({
          phase: "SWAP_IN_PROGRESS",
          providerStatus: "KNOWN_DEPOSIT_TX",
        }),
      })
    ).toBe("Finding the best rate…");
    expect(
      label({
        backend: operation({
          phase: "SWAP_IN_PROGRESS",
          providerStatus: "PROCESSING",
        }),
      })
    ).toBe("Routing through NEAR Intents…");
    expect(label({ backend: operation({ phase: "FORWARDING" }) })).toBe(
      "Arriving on Mavryk…"
    );
    expect(label({ backend: wrappedOperation("PENDING") })).toBe(
      "Confirming on Mavryk…"
    );
  });

  it("names a deposit that was seen but is not swapped yet", () => {
    const backend = operation({
      phase: "AWAITING_DEPOSIT",
      fundingStatus: "OBSERVED",
    });
    expect(label({ backend, fundingState: "confirmed" })).toBe(
      "Finding the best rate…"
    );
    expect(label({ backend, fundingState: "external" })).toBe(
      "Deposit detected…"
    );
    expect(
      label({ backend: operation({ phase: "AWAITING_DEPOSIT" }) })
    ).toBeNull();
  });

  it("gives way to the service's text when something is unusual", () => {
    expect(
      label({
        backend: operation({
          phase: "SWAP_IN_PROGRESS",
          attention: "MANUAL_REVIEW",
        }),
      })
    ).toBeNull();
    expect(label({ backend: wrappedOperation("NOT_TRACKED") })).toBeNull();
    expect(label({ backend: undefined })).toBeNull();
  });

  it("names the bridge's later steps only", () => {
    expect(
      getBridgeStageLabel(model({ status: "progress", step: 1 }))
    ).toBeNull();
    expect(getBridgeStageLabel(model({ status: "progress", step: 3 }))).toBe(
      "Confirming on Mavryk…"
    );
  });
});
