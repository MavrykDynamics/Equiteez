/**
 * `GET /app/config` (API v0.25.0): what this environment offers. Public, no
 * token. `walletProviders`, `paymentMethods` and `defaultPaymentMethod` are
 * read; other fields are ignored.
 */
import { z } from "zod";

import { rwaApi } from "~/lib/apis/rwa/client";
import type { PaymentMode } from "~/providers/WalletProvider/capabilities";
import type { WalletProviderKind } from "~/services/direct/attempt.types";

const KNOWN_PROVIDERS: readonly WalletProviderKind[] = [
  "mavryk_extension",
  "dynamic",
];

const isKnownProvider = (value: string): value is WalletProviderKind =>
  (KNOWN_PROVIDERS as readonly string[]).includes(value);

const KNOWN_PAYMENT_METHODS: readonly PaymentMode[] = ["gasless", "mvrk"];

const isKnownPaymentMethod = (value: string): value is PaymentMode =>
  (KNOWN_PAYMENT_METHODS as readonly string[]).includes(value);

// Unknown values are dropped rather than failing the whole config
const AppConfigSchema = z
  .object({
    walletProviders: z
      .array(z.string())
      .optional()
      .transform((providers) => providers?.filter(isKnownProvider)),
    paymentMethods: z
      .array(z.string())
      .optional()
      .transform((methods) => methods?.filter(isKnownPaymentMethod)),
    defaultPaymentMethod: z
      .string()
      .optional()
      .transform((method) =>
        method && isKnownPaymentMethod(method) ? method : undefined
      ),
  })
  .passthrough();

export type AppConfig = {
  /** Undefined when the backend sends none: the app falls back to its flags */
  walletProviders?: WalletProviderKind[];
  /** How this environment lets users pay for gas; undefined when not sent */
  paymentMethods?: PaymentMode[];
  /** How users of this environment pay for gas; undefined when not sent */
  defaultPaymentMethod?: PaymentMode;
};

export const APP_CONFIG_QUERY_KEY = "fetchAppConfig";

export async function fetchAppConfig(): Promise<AppConfig> {
  const { data } = await rwaApi.get<unknown>("/app/config");
  const { walletProviders, paymentMethods, defaultPaymentMethod } =
    AppConfigSchema.parse(data);

  return { walletProviders, paymentMethods, defaultPaymentMethod };
}
