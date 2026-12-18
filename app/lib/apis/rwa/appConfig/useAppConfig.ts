import { queryOptions, useQuery } from "@tanstack/react-query";

import { APP_CONFIG_QUERY_KEY, fetchAppConfig } from "./appConfig";

/** The backend caches the config for 60 s; so does the app */
const APP_CONFIG_STALE_TIME = 60_000;

export const appConfigQueryOptions = queryOptions({
  queryKey: [APP_CONFIG_QUERY_KEY],
  queryFn: fetchAppConfig,
  staleTime: APP_CONFIG_STALE_TIME,
});

/** `/app/config`, or undefined while loading or after a failed request */
export function useAppConfig() {
  const { data } = useQuery(appConfigQueryOptions);

  return data;
}
