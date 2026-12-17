import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";

import type { GasCreditTopUpItemType } from "~/lib/apis/rwa/orders/orders.types";

vi.mock("~/lib/atoms/Money", () => ({
  default: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock("./OperationHash", () => ({
  OperationHash: ({ operationHash }: { operationHash: string }) => (
    <>{operationHash}</>
  ),
}));
vi.mock(
  "~/routes/trade.$address/components/AssetTabs/OpenOrdersTab/OrderItem",
  () => ({ formatOrderDate: () => "17 Dec 2026, 10:00" })
);

import { GasCreditTopUpTableRow } from "./GasCreditTopUpTableRow";

const topUp: GasCreditTopUpItemType = {
  id: "relay:1",
  datetime: "2026-12-17T09:00:00Z",
  type: "gas_credit_top_up",
  status: "confirmed",
  operation_hash: "opHash",
  amount: 20,
  gas_credit_top_up: {
    operation_id: "op",
    amount_units: "20000000",
    token_decimals: 6,
    token_symbol: "USDT",
  },
};
const cells = (overrides: Partial<GasCreditTopUpItemType> = {}) =>
  renderToStaticMarkup(
    <GasCreditTopUpTableRow transaction={{ ...topUp, ...overrides }} />
  )
    .split('role="cell"')
    .slice(1)
    .map((cell) =>
      cell
        .replace(/^[^>]*>/, "")
        .replace(/<[^>]*>?/g, "")
        .trim()
    );

it("shows a confirmed top-up", () => {
  expect(cells()).toEqual([
    "17 Dec 202610:00",
    "Gas Credits",
    "+Top Up",
    "20 USDT",
    "Gas Station",
    "opHash",
    "CONFIRMED",
  ]);
});

it("is pending, not open, before it has a hash", () => {
  const row = cells({ status: "pending", operation_hash: null });

  expect(row[5]).toBe("—");
  expect(row[6]).toBe("PENDING");
});

it("derives the amount from its units, or admits it is unknown", () => {
  expect(cells({ amount: null })[3]).toBe("20 USDT");
  expect(
    cells({
      amount: null,
      gas_credit_top_up: { operation_id: "op", amount_units: "20000000" },
    })[3]
  ).toBe("—");
});
