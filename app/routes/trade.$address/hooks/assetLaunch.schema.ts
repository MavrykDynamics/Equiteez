import { z } from "zod";

// GET /assets/{token_address}/launch. Kept apart from the query hook so the
// API contract suite (api-contract/) can parse live responses with it.
export const LaunchCardsSchema = z.object({
  address: z.string(),
  launches: z.array(
    z
      .object({
        name: z.string().min(1),
        status: z.enum(["active", "inactive", "paused", "closed"]),
      })
      .passthrough()
  ),
});
