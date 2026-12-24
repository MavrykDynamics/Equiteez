/**
 * `GET /app/config` (API v0.25.0): what this environment offers. Public, no
 * token. Only `walletProviders` is read for now; other fields are ignored.
 */
import { z } from "zod";

import { rwaApi } from "~/lib/apis/rwa/client";
import type { WalletProviderKind } from "~/services/direct/attempt.types";

const KNOWN_PROVIDERS: readonly WalletProviderKind[] = [
  "mavryk_extension",
  "dynamic",
];

const isKnownProvider = (value: string): value is WalletProviderKind =>
  (KNOWN_PROVIDERS as readonly string[]).includes(value);

// Unknown providers are dropped rather than failing the whole config
const AppConfigSchema = z
  .object({
    walletProviders: z
      .array(z.string())
      .optional()
      .transform((providers) => providers?.filter(isKnownProvider)),
  })
  .passthrough();

export type AppConfig = {
  /** Undefined when the backend sends none: the app falls back to its flags */
  walletProviders?: WalletProviderKind[];
};

export const APP_CONFIG_QUERY_KEY = "fetchAppConfig";

export async function fetchAppConfig(): Promise<AppConfig> {
  const { data } = await rwaApi.get<unknown>("/app/config");
  const { walletProviders } = AppConfigSchema.parse(data);

  return { walletProviders };
}
