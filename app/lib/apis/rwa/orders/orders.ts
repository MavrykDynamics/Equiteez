import { isAxiosError } from "axios";

import { rwaApi } from "~/lib/apis/rwa/client";
import {
  OpenOrdersSchema,
  OrderHistorySchema,
  TransactionHistorySchema,
  TransferHistorySchema,
} from "~/lib/apis/rwa/orders/orders.schema";
import {
  OpenOrdersResponseType,
  OrderHistoryResponseType,
  TransactionHistoryResponseType,
  TransferHistoryResponseType,
  WalletTransferHistoryParams,
} from "~/lib/apis/rwa/orders/orders.types";
import { requestFreshQuery } from "~/lib/apis/rwa/freshness";

type WalletOpenOrdersParams = {
  walletAddress: string;
  page?: number;
  perPage?: number;
  search?: string;
  sort?: string;
  tokenAddress?: string;
};

type WalletOrdersParams = {
  walletAddress: string;
  page?: number;
  perPage?: number;
  search?: string;
  sort?: string;
  tokenAddress?: string;
};

export const fetchWalletOpenOrders = async ({
  walletAddress,
  page,
  perPage,
  search,
  sort,
  tokenAddress,
}: WalletOpenOrdersParams): Promise<OpenOrdersResponseType> => {
  const query = new URLSearchParams();

  if (page) {
    query.set("page", String(page));
  }

  if (perPage) {
    query.set("per_page", String(perPage));
  }

  if (search) {
    query.set("search", search);
  }

  if (sort) {
    query.set("sort", sort);
  }

  if (tokenAddress) {
    query.set("token_address", tokenAddress);
  }

  // query.set("status", "open,expired");
  query.set("refund", "none,claimable");

  const response = await requestFreshQuery({
    api: rwaApi,
    freshEnabled: page === undefined || page === 1,
    query,
    queryKeyStart: "fetchWalletOpenOrders",
    url: `/wallets/${walletAddress}/orders`,
  });
  const parsedData = OpenOrdersSchema.parse(response.data);

  return parsedData;
};

const ORDER_TYPES = ["limit_sell", "limit_buy", "market_buy", "market_sell"];

/** `/transactions` of the given types, under the order-history freshness key */
const fetchWalletTransactions = async (
  {
    walletAddress,
    page,
    perPage,
    search,
    sort,
    tokenAddress,
  }: WalletOrdersParams,
  types: string[]
): Promise<unknown> => {
  const query = new URLSearchParams();

  if (page) {
    query.set("page", String(page));
  }

  if (perPage) {
    query.set("per_page", String(perPage));
  }

  if (search) {
    query.set("search", search);
  }

  if (sort) {
    query.set("sort", sort);
  }

  if (tokenAddress) {
    query.set("token_address", tokenAddress);
  }

  types.forEach((type) => query.append("types", type));

  const { data } = await requestFreshQuery({
    api: rwaApi,
    freshEnabled: page === undefined || page === 1,
    query,
    queryKeyStart: "fetchWalletOrderHistory",
    url: `/wallets/${walletAddress}/transactions`,
  });

  return data;
};

export const fetchWalletOrderHistory = async (
  params: WalletOrdersParams
): Promise<OrderHistoryResponseType> =>
  OrderHistorySchema.parse(await fetchWalletTransactions(params, ORDER_TYPES));

/**
 * Orders plus launchpad purchases (`primary_buy`, API v0.25.0), and Gas
 * Credits top-ups where they exist. The purchases' `primary_payment` legs stay
 * out: the buy's total already includes them.
 */
export const fetchWalletTransactionHistory = async ({
  withTopUps = false,
  ...params
}: WalletOrdersParams & {
  withTopUps?: boolean;
}): Promise<TransactionHistoryResponseType> => {
  const types = [...ORDER_TYPES, "primary_buy"];

  if (withTopUps) {
    try {
      return TransactionHistorySchema.parse(
        await fetchWalletTransactions(params, [...types, "gas_credit_top_up"])
      );
    } catch (error) {
      // A backend without this type: the rest of the history still loads
      if (!isAxiosError(error) || error.response?.status !== 400) throw error;
    }
  }

  return TransactionHistorySchema.parse(
    await fetchWalletTransactions(params, types)
  );
};

export const fetchWalletTransferHistoryResponse = async ({
  types = ["deposit", "withdrawal"],
  walletAddress,
  page,
  perPage,
  search,
  sort,
  tokenAddress,
}: WalletTransferHistoryParams): Promise<unknown> => {
  const query = new URLSearchParams();

  if (page) {
    query.set("page", String(page));
  }

  if (perPage) {
    query.set("per_page", String(perPage));
  }

  if (search) {
    query.set("search", search);
  }

  if (sort) {
    query.set("sort", sort);
  }

  if (tokenAddress) {
    query.set("token_address", tokenAddress);
  }

  types.forEach((type) => query.append("types", type));

  const { data } = await requestFreshQuery({
    api: rwaApi,
    freshEnabled: page === undefined || page === 1,
    query,
    queryKeyStart: "fetchWalletTransferHistory",
    url: `/wallets/${walletAddress}/transactions`,
  });

  return data;
};

export const fetchWalletTransferHistory = async (
  params: WalletTransferHistoryParams
): Promise<TransferHistoryResponseType> =>
  TransferHistorySchema.parse(await fetchWalletTransferHistoryResponse(params));
