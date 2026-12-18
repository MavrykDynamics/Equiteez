import { z } from "zod";

const CurrencyAmountSchema = z.object({
  timestamp: z.string(),
  usd: z.number(),
  eur: z.number(),
  btc: z.number(),
  eth: z.number(),
  jpy: z.number(),
  cny: z.number(),
  krw: z.number(),
  gbp: z.number(),
  rub: z.number(),
  aed: z.number(),
});

const RawSupplySchema = z.string().regex(/^(0|[1-9][0-9]*)$/);

const SupplyBlockSchema = z.object({
  level: z.number(),
  hash: z.string(),
  timestamp: z.string(),
});

const SupplyQualitySchema = z.object({
  status: z.enum(["fresh", "stale", "unavailable"]),
  reason: z.string().optional(),
  observed_at: z.string().optional(),
  price_at: z.string().optional(),
  decimals_version: z.number().optional(),
  block: SupplyBlockSchema.optional(),
});

const SupplyStateSchema = SupplyQualitySchema.extend({
  source: z.literal("mvkt"),
  version: z.string().optional(),
  identity: z
    .object({
      network: z.string(),
      contract: z.string(),
      token_id: z.string(),
    })
    .optional(),
  indexed_head: SupplyBlockSchema.optional(),
});

const SupplyDataQualitySchema = z.object({
  total_supply: SupplyQualitySchema.optional(),
  circulating_supply: SupplyQualitySchema.optional(),
  fdv: SupplyQualitySchema.optional(),
  market_cap: SupplyQualitySchema.optional(),
});

const QuotePriceSchema = z.object({
  value: z.number(),
  currency: z.string(),
});

const AssetHighlightsChangeSchema = z.object({
  pct: z.number(),
  abs: z.number(),
  currency: z.string(),
});

const TokenMetadataSchema = z.object({
  icon: z.string().optional(),
  name: z.string(),
  symbol: z.string(),
  decimals: z.number().int().min(0).max(40),
});

const QuoteTokenSchema = z.object({
  address: z.string(),
  token_id: z.number(),
  symbol: z.string(),
  decimals: z.number(),
});

const OrderbookSchema = z.object({
  address: z.string(),
  quote_token: QuoteTokenSchema,
  buy_order_fee: z.number(),
  sell_order_fee: z.number(),
  updated_at: z.string(),
});

const AssetProfileItemSchema = z.object({
  id: z.string(),
  name: z.string(),
});

// Optional profile content is parsed leniently: a malformed field is dropped
// instead of rejecting the whole asset.
const OptionalTextSchema = z.string().optional().catch(undefined);

const AssetContentItemSchema = z.object({
  title: z.string().trim().min(1),
  description: z.string().trim().min(1),
});

type AssetContentItem = z.infer<typeof AssetContentItemSchema>;

// Keeps valid items in order and skips malformed ones.
const AssetContentItemsSchema = z
  .array(z.unknown())
  .transform((items) =>
    items.flatMap((item): AssetContentItem[] => {
      const result = AssetContentItemSchema.safeParse(item);

      return result.success ? [result.data] : [];
    })
  )
  .optional()
  .catch(undefined);

/** One titled text block (Redemption, Origin); omitted when malformed */
const AssetContentSectionSchema = AssetContentItemSchema.optional().catch(
  undefined
);

const AssetLocationSchema = z
  .object({
    description: OptionalTextSchema,
    name: OptionalTextSchema,
    city: OptionalTextSchema,
    country: OptionalTextSchema,
    coordinates: z
      .object({ lat: z.number(), lng: z.number() })
      .optional()
      .catch(undefined),
  })
  .optional()
  .catch(undefined);

const AssetProfileSchema = z.object({
  description: z.string(),
  tagline: OptionalTextSchema,
  asset_type: z.string(),
  status: z.string(),
  lifecycle: z.string(),
  image_url: z.string().optional(),
  // The API omits `gallery` for assets without one; an empty gallery renders nothing.
  gallery: z.array(z.object({ kind: z.string(), url: z.string() })).default([]),
  features: z.array(AssetProfileItemSchema).optional(),
  amenities: z.array(AssetProfileItemSchema).optional(),
  why_invest: AssetContentItemsSchema,
  how_it_works: AssetContentItemsSchema,
  redemption: AssetContentSectionSchema,
  // API v0.25.0; for XAUG it holds the text Location used to carry
  origin: AssetContentSectionSchema,
  location: AssetLocationSchema,
});

const AssetFinanceSchema = z.object({
  value_per_token: z.number().optional(),
  total_dividends_distributed: z.string(),
  max_supply: z.string().optional(),
  mintable: z.boolean().optional(),
  decimals: z.number(),
});

const AssetContractSchema = z.object({
  type: z.string(),
  address: z.string(),
  status: z.string(),
  trading_pair: z.string(),
  trading_pair_address: z.string(),
  tokens_sold: z.string(),
  min_purchase_amount: z.number(),
  deployed_at: z.string(),
});

const AssetAthSchema = z.object({
  price: CurrencyAmountSchema,
  date: z.string(),
});

const AssetStatsSchema = z.object({
  symbol: z.string().optional(),
  price: CurrencyAmountSchema.optional(),
  volume_24h: CurrencyAmountSchema.optional(),
  market_cap: CurrencyAmountSchema.optional(),
  fdv: CurrencyAmountSchema.optional(),
  total_supply: RawSupplySchema.optional(),
  circulating_supply: RawSupplySchema.optional(),
  ath: AssetAthSchema.optional(),
  avg_hold_time_days: z.number().optional(),
  updated_at: z.number().optional(),
  data_quality: SupplyDataQualitySchema.optional(),
});

export const AssetSchema = z.object({
  address: z.string(),
  metadata: TokenMetadataSchema,
  total_supply: RawSupplySchema.optional(),
  supply: SupplyStateSchema.optional(),
  holders_count: z.number(),
  market_type: z.string(),
  category: z.string(),
  apy: z.number().nullable(),
  orderbook: OrderbookSchema.optional(),
  profile: AssetProfileSchema,
  finance: AssetFinanceSchema,
  contracts: z.array(AssetContractSchema),
  created_at: z.string().optional(),
  updated_at: z.string(),
  stats: AssetStatsSchema.optional(),
  launch_status: z.string().optional(),
  has_active_launch: z.boolean().optional(),
});

export const AssetsSchema = z.object({
  items: z.array(AssetSchema),
});

export const AssetHighlightSchema = z.object({
  address: z.string(),
  symbol: z.string(),
  name: z.string(),
  icon: z.string().optional(),
  market_type: z.string(),
  price: CurrencyAmountSchema.optional(),
  quote_price: QuotePriceSchema.optional(),
  change_24h: AssetHighlightsChangeSchema.nullable(),
  volume_24h: CurrencyAmountSchema.optional(),
  listed_at: z.string(),
});

export const AssetsHighlightsSchema = z.object({
  // Null when the price snapshot is unavailable; top_gainers is then empty
  as_of: z.string().nullable(),
  top_gainers: z.array(AssetHighlightSchema),
  trending: z.array(AssetHighlightSchema),
  newly_added: z.array(AssetHighlightSchema),
});
