// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { IntentsReview } from "~/hooks/useIntentsDeposit";
import {
  fixtureCatalog,
  fixtureDeposit,
  fixtureOperationId,
  fixtureOption,
  fixtureSettlement,
  fixtureSolanaOption,
  instructions,
  preview,
  request,
} from "~/lib/intents/intents.fixtures";
import type { IntentOperations } from "~/providers/TransactionsProvider/intentOperations";
import { IntentsAddressView } from "./IntentsAddressView";

vi.mock("~/lib/atoms/CopyButton", () => ({
  CopyButton: ({ text }: { text: string }) => <button>{text}</button>,
}));
vi.mock("~/lib/atoms/RTooltip/RTooltip", () => ({
  RTooltip: ({ children }: { children: ReactNode }) => children,
}));

const review: Extract<IntentsReview, { phase: "operation" }> = {
  phase: "operation",
  key: "k",
  session: {} as IntentOperations,
  option: fixtureOption,
  settlement: fixtureSettlement,
  request: request(),
  preview: preview(),
  localId: "local-1",
};

beforeEach(() => vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true));
afterEach(() => vi.unstubAllGlobals());

async function renderView({ disabled = false } = {}) {
  const element = document.createElement("div");
  document.body.appendChild(element);
  const root = createRoot(element);
  const onCoinChange = vi.fn();
  const onNetworkChange = vi.fn();
  await act(async () =>
    root.render(
      <IntentsAddressView
        instructions={instructions()}
        now={Date.parse("2026-11-13T10:08:55.000Z")}
        onBack={vi.fn()}
        onClose={vi.fn()}
        operationId={fixtureOperationId}
        review={review}
        sourcePick={{
          options: fixtureCatalog.options,
          disabled,
          onCoinChange,
          onNetworkChange,
        }}
      />
    )
  );
  const field = (label: string) =>
    element.querySelector<HTMLButtonElement>(
      `button[aria-haspopup][aria-label^="${label}"]`
    )!;
  const click = (target: Element | null | undefined) =>
    act(async () => (target as HTMLElement).click());
  /** Row of the open list, by the text it starts with. */
  const row = (text: string) =>
    [...element.querySelectorAll('[role="listbox"] button')].find((item) =>
      item.textContent?.startsWith(text)
    );
  const unmount = async () => {
    await act(async () => root.unmount());
    element.remove();
  };
  return {
    element,
    field,
    click,
    row,
    unmount,
    onCoinChange,
    onNetworkChange,
  };
}

describe("IntentsAddressView", () => {
  it("shows the coin and the network above the address, as in the design", async () => {
    const { element, field, unmount } = await renderView();
    try {
      expect(field("Coin").getAttribute("aria-label")).toBe("Coin: USDC");
      expect(field("Network").textContent).toBe("BASEBase");
      const text = element.textContent!;
      expect(text.indexOf("Network")).toBeLessThan(
        text.indexOf("Your USDC deposit address on Base")
      );
      expect(text).toContain(fixtureDeposit);
    } finally {
      await unmount();
    }
  });

  it("reports another network of the coin", async () => {
    const view = await renderView();
    try {
      await view.click(view.field("Network"));
      await view.click(view.row("ARB"));
      const arbitrum = fixtureCatalog.options.find(
        ({ asset, network }) => asset.symbol === "USDC" && network.key === "arb"
      )!;
      expect(view.onNetworkChange).toHaveBeenCalledWith(arbitrum.assetId);
      expect(view.onCoinChange).not.toHaveBeenCalled();
    } finally {
      await view.unmount();
    }
  });

  it("reports a coin with one network together with that network", async () => {
    const view = await renderView();
    try {
      await view.click(view.field("Coin"));
      await view.click(view.row("SOL"));
      expect(view.onCoinChange).toHaveBeenCalledWith("SOL");
      expect(view.onNetworkChange).toHaveBeenCalledWith(
        fixtureSolanaOption.assetId
      );
    } finally {
      await view.unmount();
    }
  });

  it("locks both while the wallet is asked to send", async () => {
    const { field, unmount } = await renderView({ disabled: true });
    try {
      expect(field("Coin").disabled).toBe(true);
      expect(field("Network").disabled).toBe(true);
    } finally {
      await unmount();
    }
  });

  it("keeps the rows the design doesn't have behind Show Details", async () => {
    const { element, click, unmount } = await renderView();
    try {
      expect(element.textContent).toContain("Send exactly25.00 USDC");
      expect(element.textContent).toContain("Send within1:05");
      expect(element.textContent).not.toContain("Operation ID");
      const toggle = [...element.querySelectorAll("button")].find(
        (item) => item.textContent === "Show Details"
      );
      await click(toggle);
      expect(element.textContent).toContain("You get at least24.67 wUSDT");
      expect(element.textContent).toContain("Refunds go to");
      expect(element.textContent).toContain(fixtureOperationId);
    } finally {
      await unmount();
    }
  });
});
