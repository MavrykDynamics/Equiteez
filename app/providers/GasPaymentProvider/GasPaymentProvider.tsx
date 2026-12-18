/**
 * How the connected wallet pays for orders: gasless (Gas Credits) or MVRK.
 *
 * The environment decides, not the user: `defaultPaymentMethod` of
 * `/app/config`, and gasless when the config does not say or cannot be read.
 * The backend also refuses gasless actions while the wallet's saved
 * preference is MVRK, so a gasless wallet's preference is set to match.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
} from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { appConfigQueryOptions } from "~/lib/apis/rwa/appConfig";
import { rwaApiUrl } from "~/lib/apis/rwa/config";
import {
  fetchPaymentPreference,
  savePaymentPreference,
  toPaymentPreferenceError,
} from "~/lib/apis/rwa/paymentPreference/paymentPreference";
import { relayScope } from "~/lib/relay/relay.storage";
import { useAuthContext } from "~/providers/AuthProvider/auth.provider";
import { useUserContext } from "~/providers/UserProvider/user.provider";
import type { PaymentMode } from "~/providers/WalletProvider/capabilities";
import { useWalletContext } from "~/providers/WalletProvider/wallet.provider";

export const paymentPreferenceQueryKey = (wallet: string | null) =>
  ["payment-preference", rwaApiUrl, wallet] as const;

function useGasPaymentOwner() {
  const { identity, getToolkit } = useWalletContext();
  const { userAddress } = useUserContext();
  const { authenticatedWalletAddress, isAuthenticated, isAuthLoading } =
    useAuthContext();
  const queryClient = useQueryClient();
  const appConfig = useQuery(appConfigQueryOptions);

  // Signed in with the connected wallet: the API reads only its own data
  const wallet =
    identity &&
    identity.address === userAddress &&
    isAuthenticated &&
    !isAuthLoading &&
    authenticatedWalletAddress === userAddress
      ? userAddress
      : null;
  const epoch = identity?.epoch;
  const chainId = identity?.chainId ?? null;
  // Mavryk Wallet builds a toolkit per call: keep one per connected wallet
  const toolkit = useMemo(
    () => (epoch === undefined ? null : getToolkit()),
    [epoch, getToolkit]
  );
  const scope =
    wallet && toolkit && chainId
      ? relayScope({
          rpcUrl: toolkit.rpc.getRpcUrl(),
          chainId,
          apiUrl: rwaApiUrl,
          wallet,
        })
      : null;

  // Unknown only while the config loads
  const method: PaymentMode | null = appConfig.data
    ? (appConfig.data.defaultPaymentMethod ?? "gasless")
    : appConfig.isError
      ? "gasless"
      : null;
  const isGaslessOffered =
    method === "gasless" ||
    Boolean(appConfig.data?.paymentMethods?.includes("gasless"));

  const preference = useQuery({
    queryKey: paymentPreferenceQueryKey(wallet),
    queryFn: ({ signal }) => fetchPaymentPreference(wallet!, signal),
    enabled: Boolean(wallet && method === "gasless"),
    retry: false,
  });
  const saved = wallet ? preference.data : undefined;
  // One attempt per saved version: a failed write is not retried in a loop
  const syncedRef = useRef<string | null>(null);

  useEffect(() => {
    if (!wallet || !saved || method !== "gasless") return;
    if (saved.method === "gasless") return;

    const attempt = `${wallet}:${saved.version}`;
    if (syncedRef.current === attempt) return;
    syncedRef.current = attempt;

    const queryKey = paymentPreferenceQueryKey(wallet);

    savePaymentPreference(wallet, {
      method: "gasless",
      expectedVersion: saved.version,
    })
      .then((next) => queryClient.setQueryData(queryKey, next))
      .catch((error: unknown) => {
        // Changed meanwhile, or the answer was lost: read it again; the next
        // version gets its own attempt
        if (
          ["conflict", "unknown"].includes(toPaymentPreferenceError(error).kind)
        )
          void queryClient.refetchQueries({ queryKey, exact: true });
        else console.warn("Could not update the saved payment method");
      });
  }, [method, queryClient, saved, wallet]);

  const { refetch } = preference;
  const reload = useCallback(() => void refetch(), [refetch]);

  return useMemo(
    () => ({
      /** null while the config loads */
      method,
      /** Gasless is used here, or was: its actions are followed */
      isGaslessOffered,
      isLoading: method === null,
      /** Reads the saved preference again, after the backend refused it */
      reload,
      /** Wallet, network and backend the relay records belong to */
      scope,
      wallet,
      chainId,
      toolkit,
    }),
    [chainId, isGaslessOffered, method, reload, scope, toolkit, wallet]
  );
}

const GasPaymentContext = createContext<ReturnType<
  typeof useGasPaymentOwner
> | null>(null);

export function GasPaymentProvider({ children }: React.PropsWithChildren) {
  return (
    <GasPaymentContext.Provider value={useGasPaymentOwner()}>
      {children}
    </GasPaymentContext.Provider>
  );
}

export function useGasPayment() {
  const context = useContext(GasPaymentContext);

  if (!context) throw new Error("useGasPayment requires GasPaymentProvider");
  return context;
}
