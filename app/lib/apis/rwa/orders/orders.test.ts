import { beforeEach, expect, it, vi } from "vitest";

import {
  fetchWalletOrderHistory,
  fetchWalletTransactionHistory,
} from "./orders";

const mocks = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("~/lib/apis/rwa/client", () => ({ rwaApi: { get: mocks.get } }));

const order = {
  id: "order:1",
  type: "limit_buy",
  datetime: "2026-11-30T08:00:00Z",
  token_address: "asset",
  operation_hash: "op1",
  amount: 1,
  currency: "usd",
  price_per_token: 10,
  total: 10,
  status: "fulfilled",
  orderbook_address: "orderbook",
  quote_token: { address: "usdt", price_per_token: 10, total: 10 },
};

const launchpadBuy = {
  id: "transfer:2",
  type: "primary_buy",
  datetime: "2026-11-30T09:00:00Z",
  token_address: "asset",
  operation_hash: null,
  amount: 0.15,
  currency: "usd",
  price_per_token: null,
  total: null,
  status: "confirmed",
};

const page = (items: unknown[]) => ({
  headers: {},
  data: {
    items,
    page: 1,
    per_page: 10,
    total: items.length,
    total_pages: 1,
    truncated: false,
    as_of: {},
  },
});

const requestedTypes = () =>
  new URL(
    mocks.get.mock.calls[0][0],
    "https://example.com"
  ).searchParams.getAll("types");

beforeEach(() => mocks.get.mockReset());

it("keeps the order history to orders", async () => {
  mocks.get.mockResolvedValue(page([order]));

  await fetchWalletOrderHistory({ walletAddress: "buyer" });

  expect(requestedTypes()).toEqual([
    "limit_sell",
    "limit_buy",
    "market_buy",
    "market_sell",
  ]);
});

it("lists orders and launchpad buys in the transaction history", async () => {
  mocks.get.mockResolvedValue(page([launchpadBuy, order]));

  const result = await fetchWalletTransactionHistory({
    walletAddress: "buyer",
  });

  expect(requestedTypes()).toEqual([
    "limit_sell",
    "limit_buy",
    "market_buy",
    "market_sell",
    "primary_buy",
  ]);
  expect(result.items).toMatchObject([
    { type: "primary_buy", total: null, operation_hash: null },
    { type: "limit_buy", orderbook_address: "orderbook" },
  ]);
});
