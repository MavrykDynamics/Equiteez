/**
 * How the connected wallet pays for orders: gasless (Gas Credits) or MVRK.
 *
 * The environment decides, not the user: `defaultPaymentMethod` of
 * `/app/config`, and gasless when the config does not say or cannot be read.
 */
import { createContext, useContext, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";

import { appConfigQueryOptions } from "~/lib/apis/rwa/appConfig";
import { rwaApiUrl } from "~/lib/apis/rwa/config";
import { relayScope } from "~/lib/relay/relay.storage";
import { useAuthContext } from "~/providers/AuthProvider/auth.provider";
import { useUserContext } from "~/providers/UserProvider/user.provider";
import type { PaymentMode } from "~/providers/WalletProvider/capabilities";
import { useWalletContext } from "~/providers/WalletProvider/wallet.provider";

function useGasPaymentOwner() {
  const { identity, getToolkit } = useWalletContext();
  const { userAddress } = useUserContext();
  const { authenticatedWalletAddress, isAuthenticated, isAuthLoading } =
    useAuthContext();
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

  return useMemo(
    () => ({
      /** null while the config loads */
      method,
      /** Gasless is used here, or was: its actions are followed */
      isGaslessOffered,
      isLoading: method === null,
      /** Wallet, network and backend the relay records belong to */
      scope,
      wallet,
      chainId,
      toolkit,
    }),
    [chainId, isGaslessOffered, method, scope, toolkit, wallet]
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
