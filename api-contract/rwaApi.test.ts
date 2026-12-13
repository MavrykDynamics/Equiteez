/**
 * Live API contract: calls the RWA backend and the prices service and parses
 * every response with the schema the app itself uses. A response the app would
 * reject fails the suite; an unreachable service only skips the check.
 *
 *   npm run test:contract
 *   RWA_API=https://api.rwa.equiteez.com/api/v1 npm run test:contract
 */
import { afterAll, describe, it, type TaskContext } from "vitest";
import { z, type ZodTypeAny } from "zod";

import {
  AssetsHighlightsSchema,
  AssetsSchema,
} from "~/lib/apis/rwa/assets/assets.schema";
import { OrderbookDepthSchema } from "~/lib/apis/rwa/orderbookDepth/orderbookDepth.schema";
import {
  AssetPriceChangeSchema,
  AssetPriceSeriesSchema,
  PricesSchema,
} from "~/lib/apis/rwa/prices/prices.schema";
import { LaunchCardsSchema } from "~/routes/trade.$address/hooks/assetLaunch.schema";

import {
  RWA_API,
  RWA_SERVICES_API,
  checkResponse,
  fetchJson,
  recordSkipped,
  writeReport,
} from "./helpers";

type EndpointCheck = {
  label: string;
  url: string;
  schema: ZodTypeAny;
  /**
   * Runs on every 200 JSON body, valid or not: extra rules the app enforces,
   * or reading data the next checks need.
   */
  check?: (body: unknown) => string | null;
};

// Read loosely, so the per-asset checks still run when /assets itself fails
// the app's schema somewhere unrelated.
const AssetRefsSchema = z.object({
  items: z.array(
    z.object({
      address: z.string(),
      market_type: z.string().optional(),
      metadata: z.object({ symbol: z.string() }).partial().optional(),
      orderbook: z.unknown().optional(),
      launch_status: z.string().optional(),
    })
  ),
});

type AssetRef = z.infer<typeof AssetRefsSchema>["items"][number];

let assetRefs: AssetRef[] | null = null;

const symbolOf = (asset: AssetRef) => asset.metadata?.symbol ?? asset.address;

async function runChecks(checks: EndpointCheck[], { skip }: TaskContext) {
  const failures: string[] = [];
  let reachedCount = 0;

  for (const { label, url, schema, check } of checks) {
    const result = await fetchJson(url);
    if (result.kind === "unavailable") {
      recordSkipped(label, `unreachable (${result.reason})`);
      continue;
    }

    reachedCount++;
    const schemaFailure = checkResponse(label, result, schema);
    const ruleFailure =
      result.status === 200 && result.isJson
        ? (check?.(result.body) ?? null)
        : null;
    if (schemaFailure) failures.push(schemaFailure);
    if (ruleFailure) failures.push(ruleFailure);
  }

  if (failures.length) {
    throw new Error(
      `${failures.length} response(s) no longer match the app:\n\n${failures.join("\n\n")}`
    );
  }
  if (!reachedCount) skip();
}

function requireAssets(context: TaskContext, select: (a: AssetRef) => boolean) {
  if (!assetRefs) {
    recordSkipped(context.task.name, "GET /assets gave no asset list");
    context.skip();
  }
  const selected = (assetRefs ?? []).filter(select);
  if (!selected.length) {
    recordSkipped(context.task.name, "no asset on this backend needs it");
    context.skip();
  }

  return selected;
}

describe(`RWA backend (${RWA_API})`, () => {
  it("GET /assets", async (context) => {
    await runChecks(
      [
        {
          label: "GET /assets",
          url: `${RWA_API}/assets`,
          schema: AssetsSchema,
          check: (body) => {
            const refs = AssetRefsSchema.safeParse(body);
            if (refs.success) assetRefs = refs.data.items;

            return refs.success && refs.data.items.length === 0
              ? "GET /assets: the catalog is empty"
              : null;
          },
        },
      ],
      context
    );
  });

  it("GET /assets/highlights", async (context) => {
    await runChecks(
      [
        {
          label: "GET /assets/highlights",
          url: `${RWA_API}/assets/highlights`,
          schema: AssetsHighlightsSchema,
        },
      ],
      context
    );
  });

  it("GET /assets/{token_address}/orderbook", async (context) => {
    const assets = requireAssets(context, (asset) => Boolean(asset.orderbook));

    await runChecks(
      assets.map((asset) => ({
        label: `GET /assets/{token_address}/orderbook [${symbolOf(asset)}]`,
        url: `${RWA_API}/assets/${encodeURIComponent(asset.address)}/orderbook?limit=50`,
        schema: OrderbookDepthSchema,
      })),
      context
    );
  });

  it("GET /assets/{token_address}/launch", async (context) => {
    const assets = requireAssets(context, (asset) =>
      Boolean(asset.launch_status)
    );

    await runChecks(
      assets.map((asset) => {
        const label = `GET /assets/{token_address}/launch [${symbolOf(asset)}]`;

        return {
          label,
          url: `${RWA_API}/assets/${encodeURIComponent(asset.address)}/launch`,
          schema: LaunchCardsSchema,
          // assetLaunchQueryOptions rejects a card for another asset.
          check: (body) => {
            const cards = LaunchCardsSchema.safeParse(body);

            return !cards.success || cards.data.address === asset.address
              ? null
              : `${label}: answered for ${cards.data.address}`;
          },
        };
      }),
      context
    );
  });
});

describe(`RWA prices service (${RWA_SERVICES_API})`, () => {
  it("GET ?in=usd", async (context) => {
    await runChecks(
      [
        {
          label: "GET /rwa?in=usd",
          url: `${RWA_SERVICES_API}?in=usd`,
          schema: PricesSchema,
        },
      ],
      context
    );
  });

  // The trade page shows the price chart for every non-primary asset.
  it("GET /{symbol}-usdt/series and /change", async (context) => {
    const assets = requireAssets(
      context,
      (asset) =>
        asset.market_type !== "primary" && Boolean(asset.metadata?.symbol)
    );

    await runChecks(
      assets.flatMap((asset) => {
        const pair = `${symbolOf(asset)}-usdt`;

        return [
          {
            label: `GET /rwa/{symbol}-usdt/series [${symbolOf(asset)}]`,
            url: `${RWA_SERVICES_API}/${pair}/series?interval=1h&in=usd&limit=100`,
            schema: AssetPriceSeriesSchema,
          },
          {
            label: `GET /rwa/{symbol}-usdt/change [${symbolOf(asset)}]`,
            url: `${RWA_SERVICES_API}/${pair}/change?periods=24h,7d,30d&in=usd`,
            schema: AssetPriceChangeSchema,
          },
        ];
      }),
      context
    );
  });
});

afterAll(() => {
  writeReport();
});
