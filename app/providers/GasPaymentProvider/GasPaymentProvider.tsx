/**
 * How the connected wallet pays for orders: gasless (Gas Credits) or MVRK.
 *
 * The backend decides what the environment offers (`/app/config`) and stores
 * the user's choice (`/payment-preference`). An unknown choice stays `null`:
 * the app never falls back from gasless to spending the user's MVRK.
 */
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
} from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { appConfigQueryOptions } from "~/lib/apis/rwa/appConfig";
import { rwaApiUrl } from "~/lib/apis/rwa/config";
import {
  fetchPaymentPreference,
  savePaymentPreference,
  toPaymentPreferenceError,
} from "~/lib/apis/rwa/paymentPreference/paymentPreference";
import type { PaymentPreference } from "~/lib/apis/rwa/paymentPreference/paymentPreference.types";
import { relayScope } from "~/lib/relay/relay.storage";
import { useAuthContext } from "~/providers/AuthProvider/auth.provider";
import { useUserContext } from "~/providers/UserProvider/user.provider";
import type { PaymentMode } from "~/providers/WalletProvider/capabilities";
import { useWalletContext } from "~/providers/WalletProvider/wallet.provider";

export const paymentPreferenceQueryKey = (wallet: string | null) =>
  ["payment-preference", rwaApiUrl, wallet] as const;

const LOAD_ERROR = "Payment settings could not be loaded. Try again.";

const getSaveErrorMessage = (error: unknown) => {
  switch (toPaymentPreferenceError(error).kind) {
    case "conflict":
      return "The payment method was changed on another device. Check it and choose again.";
    case "unknown":
      return "The change could not be confirmed. Check the payment method and choose again.";
    case "unauthorized":
      return "Sign in again to change the payment method.";
    case "unavailable":
      return "Payment settings are temporarily unavailable. Try again later.";
    default:
      return "The payment method could not be saved. Try again.";
  }
};

function useGasPaymentOwner() {
  const { identity, getToolkit } = useWalletContext();
  const { userAddress } = useUserContext();
  const { authenticatedWalletAddress, isAuthenticated, isAuthLoading } =
    useAuthContext();
  const queryClient = useQueryClient();
  const appConfig = useQuery(appConfigQueryOptions);

  // Signed in with the connected wallet: the API reads only its own choice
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

  const methods = appConfig.data?.paymentMethods;
  // A failed config leaves it to the saved choice; the backend enforces both
  const isGaslessOffered = appConfig.data
    ? Boolean(methods?.includes("gasless"))
    : appConfig.isError;
  const preference = useQuery({
    queryKey: paymentPreferenceQueryKey(wallet),
    queryFn: ({ signal }) => fetchPaymentPreference(wallet!, signal),
    enabled: Boolean(wallet && isGaslessOffered),
    retry: false,
  });
  // Survives a failed background refetch
  const saved = wallet && isGaslessOffered ? preference.data : undefined;

  const method: PaymentMode | null =
    appConfig.data && !isGaslessOffered ? "mvrk" : (saved?.method ?? null);

  const [saveError, setSaveError] = useState<{
    wallet: string;
    message: string;
  } | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  // A ref: two clicks in one render must not send the same version twice
  const isSavingRef = useRef(false);

  const save = useCallback(
    async (next: PaymentMode) => {
      if (!wallet || !saved || isSavingRef.current) return false;

      const queryKey = paymentPreferenceQueryKey(wallet);

      isSavingRef.current = true;
      setIsSaving(true);
      setSaveError(null);

      try {
        queryClient.setQueryData<PaymentPreference>(
          queryKey,
          await savePaymentPreference(wallet, {
            method: next,
            expectedVersion: saved.version,
          })
        );
        return true;
      } catch (error) {
        const { kind } = toPaymentPreferenceError(error);

        if (kind === "conflict" || kind === "unknown") {
          await queryClient.refetchQueries({ queryKey, exact: true });
          const current = queryClient.getQueryData<PaymentPreference>(queryKey);

          // A timeout may follow a committed write: it was read back
          if (
            kind === "unknown" &&
            current?.method === next &&
            (current.version > saved.version || saved.method === next)
          ) {
            return true;
          }
        }

        setSaveError({ wallet, message: getSaveErrorMessage(error) });
        return false;
      } finally {
        isSavingRef.current = false;
        setIsSaving(false);
      }
    },
    [queryClient, saved, wallet]
  );

  const { refetch } = preference;
  const reload = useCallback(() => void refetch(), [refetch]);

  const hasLoadError = Boolean(
    wallet && method === null && preference.isError && !preference.isFetching
  );
  const error = hasLoadError
    ? LOAD_ERROR
    : saveError && saveError.wallet === wallet
      ? saveError.message
      : null;

  return useMemo(
    () => ({
      /** null until known */
      method,
      /** Gasless may be used here: show the choice and recover its actions */
      isGaslessOffered,
      /** The user may switch between gasless and MVRK */
      canChoose: Boolean(
        saved && (appConfig.isError || methods?.includes("mvrk"))
      ),
      isLoading: Boolean(wallet && method === null && !hasLoadError),
      isSaving,
      error,
      /** The choice could not be loaded: offer reload() */
      hasLoadError,
      save,
      reload,
      /** Wallet, network and backend the relay records belong to */
      scope,
      wallet,
      chainId,
      toolkit,
    }),
    [
      appConfig.isError,
      chainId,
      error,
      hasLoadError,
      isGaslessOffered,
      isSaving,
      method,
      methods,
      reload,
      save,
      saved,
      scope,
      toolkit,
      wallet,
    ]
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
