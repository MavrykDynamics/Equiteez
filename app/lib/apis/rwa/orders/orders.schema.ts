import { z } from "zod";

import { AsOfSchema } from "~/lib/apis/rwa/freshness/asOf.schema";

const QuoteTokenSchema = z.object({
  address: z.string(),
  price_per_token: z.number().nullable(),
  total: z.number().nullable(),
});

const HistoryItemBaseSchema = z.object({
  id: z.string(),
  datetime: z.string(),
  type: z.string(),
  token_address: z.string(),
  operation_hash: z.string(),
  amount: z.number(),
  currency: z.string(),
  price_per_token: z.number(),
  total: z.number(),
});

const PaginationSchema = z.object({
  page: z.number(),
  per_page: z.number(),
  total: z.number(),
  total_pages: z.number(),
  truncated: z.boolean(),
});

export const OpenOrderItemSchema = z.object({
  id: z.string(),
  order_id: z.string(),
  operation_hash: z.string(),
  side: z.string(),
  token_address: z.string(),
  orderbook_address: z.string(),
  amount: z.number(),
  refund: z
    .object({
      status: z.string(),
      token_address: z.string(),
      amount: z.number(),
      currency: z.string(),
      value: z.number(),
    })
    .optional(),
  filled_amount: z.number(),
  remaining_amount: z.number(),
  filled_percent: z.number(),
  quote_token: QuoteTokenSchema,
  currency: z.string(),
  price_per_token: z.number().nullable(),
  total: z.number().nullable(),
  status: z.string(),
  created_at: z.string(),
  expires_at: z.string().nullable(),
  expires_in_seconds: z.number().int().nullable(),
  can_cancel: z.boolean(),
});

export const OpenOrdersSchema = PaginationSchema.extend({
  items: z.array(OpenOrderItemSchema),
  as_of: AsOfSchema,
});

export const OrderHistoryItemSchema = HistoryItemBaseSchema.extend({
  status: z.string(),
  orderbook_address: z.string(),
  quote_token: QuoteTokenSchema,
});

export const OrderHistorySchema = PaginationSchema.extend({
  items: z.array(OrderHistoryItemSchema),
  as_of: AsOfSchema,
});

export const TransferHistoryItemSchema = HistoryItemBaseSchema.extend({
  price_per_token: z.number().nullable(),
  status: z.string().optional(),
  total: z.number().nullable(),
  // Omitted by the API when unknown (launchpad rows among them)
  chain_from: z.string().optional(),
  chain_to: z.string().optional(),
  from: z.string().optional(),
  to: z.string().optional(),
});

export const TransferHistorySchema = PaginationSchema.extend({
  items: z.array(TransferHistoryItemSchema),
  as_of: AsOfSchema,
});

/**
 * A launchpad purchase (API v0.25.0). A transfer row: no orderbook, and
 * `price_per_token` / `total` / `quote_token` are null or absent when the
 * payment could not be attributed.
 */
export const LaunchpadBuyItemSchema = TransferHistoryItemSchema.extend({
  type: z.literal("primary_buy"),
  operation_hash: z.string().nullable(),
  status: z.string().default("confirmed"),
  quote_token: QuoteTokenSchema.optional(),
});

/** A Gas Credits top-up, projected from relay operations into the feed. */
export const GasCreditTopUpItemSchema = z.object({
  id: z.string(),
  datetime: z.string(),
  type: z.literal("gas_credit_top_up"),
  /** `pending` for every relay state before the final one */
  status: z.string(),
  operation_hash: z.string().nullable(),
  /** In whole tokens; null when the token's decimals were not recorded */
  amount: z.number().nullable(),
  total: z.number().nullable().optional(),
  gas_credit_top_up: z.object({
    operation_id: z.string(),
    amount_units: z.string(),
    token_decimals: z.number().nullable().optional(),
    token_symbol: z.string().nullable().optional(),
  }),
});

/**
 * Activity → Transaction History: orders, launchpad purchases and Gas Credits
 * top-ups
 */
export const TransactionHistorySchema = PaginationSchema.extend({
  items: z.array(
    z.union([
      GasCreditTopUpItemSchema,
      LaunchpadBuyItemSchema,
      OrderHistoryItemSchema,
    ])
  ),
  as_of: AsOfSchema,
});
