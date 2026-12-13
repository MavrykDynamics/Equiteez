import { queryOptions } from "@tanstack/react-query";
import { rwaApi } from "~/lib/apis/rwa/client";
import { LaunchCardsSchema } from "./assetLaunch.schema";

export function assetLaunchQueryOptions(assetAddress: string) {
  return queryOptions({
    queryKey: ["asset-launch", assetAddress],
    queryFn: async () => {
      const response = await rwaApi.get(
        `/assets/${encodeURIComponent(assetAddress)}/launch`
      );
      const cards = LaunchCardsSchema.parse(response.data);
      if (cards.address !== assetAddress)
        throw new Error("The launch response does not match this asset.");
      // The endpoint is active-first/newest-first.
      const card =
        cards.launches.find((item) => item.status === "active") ??
        cards.launches[0];
      if (!card)
        throw new Error("No primary sale is available for this asset.");
      return card;
    },
    retry: false,
    // A purchase emits both launch-progress and wallet-purchase events. Keep
    // the launch card fresh briefly so their back-to-back refreshes share it.
    staleTime: 2_000,
  });
}
