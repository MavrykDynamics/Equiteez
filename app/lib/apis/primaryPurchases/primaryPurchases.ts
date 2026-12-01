import { z } from "zod";
import { fetchWalletTransferHistoryResponse } from "~/lib/apis/rwa/orders/orders";
import {
  TransferHistorySchema,
  TransferHistoryItemSchema,
} from "~/lib/apis/rwa/orders/orders.schema";
import type { WalletTransferHistoryParams } from "~/lib/apis/rwa/orders/orders.types";

export const PRIMARY_HISTORY_QUERY_KEY = "primary-purchase-history";

const receiptHistorySchema = TransferHistorySchema.extend({
  items: z.array(
    TransferHistoryItemSchema.extend({ operation_hash: z.string().nullable() })
  ),
});

/**
 * Launchpad purchases: `primary_buy` where the backend types them, plain
 * `deposit` receipts elsewhere. `primary_payment` legs are left out: their
 * amounts are already in the matching `primary_buy` total.
 */
export async function fetchPrimaryPurchaseHistory(
  params: Omit<WalletTransferHistoryParams, "types">
) {
  const data = await fetchWalletTransferHistoryResponse({
    ...params,
    types: ["deposit", "primary_buy"],
  });
  return receiptHistorySchema.parse(data);
}
