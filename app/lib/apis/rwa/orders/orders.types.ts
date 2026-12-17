import { z } from "zod";
import {
  GasCreditTopUpItemSchema,
  OpenOrderItemSchema,
  OpenOrdersSchema,
  OrderHistoryItemSchema,
  OrderHistorySchema,
  LaunchpadBuyItemSchema,
  TransactionHistorySchema,
  TransferHistoryItemSchema,
  TransferHistorySchema,
} from "~/lib/apis/rwa/orders/orders.schema";

export type OpenOrderItemType = z.infer<typeof OpenOrderItemSchema>;
export type OpenOrdersResponseType = z.infer<typeof OpenOrdersSchema>;
export type OrderHistoryItemType = z.infer<typeof OrderHistoryItemSchema>;
export type OrderHistoryResponseType = z.infer<typeof OrderHistorySchema>;
export type TransferHistoryItemType = z.infer<typeof TransferHistoryItemSchema>;
export type TransferHistoryResponseType = z.infer<typeof TransferHistorySchema>;
export type LaunchpadBuyItemType = z.infer<typeof LaunchpadBuyItemSchema>;
export type GasCreditTopUpItemType = z.infer<typeof GasCreditTopUpItemSchema>;
/** Rows about an asset: everything but Gas Credits top-ups */
export type AssetTransactionItemType =
  | OrderHistoryItemType
  | LaunchpadBuyItemType;
export type TransactionHistoryItemType =
  | AssetTransactionItemType
  | GasCreditTopUpItemType;
export type TransactionHistoryResponseType = z.infer<
  typeof TransactionHistorySchema
>;

/**
 * Transfer rows of `/transactions`. `primary_buy` / `primary_payment` are
 * launchpad purchases, typed only where the backend enables it (otherwise the
 * same rows are `deposit` / `withdrawal`); the filter accepts them everywhere.
 */
export type TransferHistoryType =
  | "deposit"
  | "withdrawal"
  | "primary_buy"
  | "primary_payment";

export type WalletTransferHistoryParams = {
  types?: TransferHistoryType[];
  walletAddress: string;
  page?: number;
  perPage?: number;
  search?: string;
  sort?: string;
  tokenAddress?: string;
};
