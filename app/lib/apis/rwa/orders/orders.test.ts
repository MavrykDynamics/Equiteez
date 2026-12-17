import { AxiosError, AxiosHeaders } from "axios";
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

// Braces: a returned mock would run as the teardown
beforeEach(() => {
  mocks.get.mockReset();
});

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

const topUp = {
  id: "relay:3",
  type: "gas_credit_top_up",
  datetime: "2026-12-17T09:00:00Z",
  token_address: "usdt",
  operation_hash: null,
  amount: 20,
  currency: "usd",
  price_per_token: null,
  total: null,
  status: "pending",
  gas_credit_top_up: {
    operation_id: "op",
    relay_status: "batched",
    amount_units: "20000000",
    token_decimals: 6,
    token_symbol: "USDT",
  },
};

it("adds Gas Credits top-ups where they exist", async () => {
  mocks.get.mockResolvedValue(page([topUp, launchpadBuy, order]));

  const result = await fetchWalletTransactionHistory({
    walletAddress: "buyer",
    withTopUps: true,
  });

  expect(requestedTypes()).toContain("gas_credit_top_up");
  expect(result.items).toMatchObject([
    { gas_credit_top_up: { amount_units: "20000000" }, status: "pending" },
    { type: "primary_buy" },
    { type: "limit_buy" },
  ]);
});

const httpError = (status: number) => {
  const headers = new AxiosHeaders();
  return new AxiosError("failed", undefined, { headers }, undefined, {
    status,
    statusText: "",
    data: {},
    headers,
    config: { headers },
  });
};

it("still loads the history when the backend refuses the top-up type", async () => {
  mocks.get
    .mockRejectedValueOnce(httpError(400))
    .mockResolvedValue(page([order]));

  const result = await fetchWalletTransactionHistory({
    walletAddress: "buyer",
    withTopUps: true,
  });

  expect(result.items).toHaveLength(1);
  expect(mocks.get.mock.lastCall?.[0]).not.toContain("gas_credit_top_up");
});

it("does not hide other failures behind a second request", async () => {
  mocks.get.mockRejectedValue(httpError(503));

  await expect(
    fetchWalletTransactionHistory({ walletAddress: "buyer", withTopUps: true })
  ).rejects.toMatchObject({ response: { status: 503 } });
  expect(mocks.get).toHaveBeenCalledOnce();
});
