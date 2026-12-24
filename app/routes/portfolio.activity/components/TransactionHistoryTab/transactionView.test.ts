import { expect, it, vi } from "vitest";

import type { TransactionHistoryItemType } from "~/lib/apis/rwa/orders/orders.types";

import {
  getTransactionInteraction,
  getTransactionSide,
} from "./transactionView";

// OrderItem pulls in the wallet SDKs; only its side parsing matters here
vi.mock(
  "~/routes/trade.$address/components/AssetTabs/OpenOrdersTab/OrderItem",
  () => ({
    getOrderDetails: (type: string) => ({
      side: type.endsWith("sell") ? "Sell" : "Buy",
    }),
  })
);

const row = (type: string) => ({ type }) as TransactionHistoryItemType;

it("shows a launchpad purchase as a buy without a trading pair", () => {
  expect(getTransactionSide(row("primary_buy"))).toEqual({
    side: "Buy",
    isBuy: true,
  });
  expect(getTransactionInteraction(row("primary_buy"), "XAUG")).toBe(
    "Launchpad"
  );
});

it("keeps an order's side and pair", () => {
  expect(getTransactionSide(row("market_sell")).isBuy).toBe(false);
  expect(getTransactionInteraction(row("limit_buy"), "XAUG")).toBe("XAUG/USDT");
});
