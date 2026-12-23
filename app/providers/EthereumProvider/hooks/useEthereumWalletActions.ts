import { useCallback, useEffect, useRef, useState } from "react";
import { useConnectModal } from "@rainbow-me/rainbowkit";
import { useDisconnect, useSwitchChain, type Connector } from "wagmi";

import { ETHEREUM_CHAIN } from "../ethereum.config";
import {
  getEthereumErrorMessage,
  type EthereumAction,
} from "../helpers/ethereumErrors";

/**
 * Connect opens the RainbowKit modal, which reports its own errors. Network
 * switches and disconnects run one at a time; `resetError` drops their error
 * and any late result.
 */
export function useEthereumWalletActions(
  isConnected: boolean,
  activeConnector: Connector | undefined,
  chainId: number | undefined
) {
  const { openConnectModal } = useConnectModal();
  const { disconnectAsync } = useDisconnect();
  const { switchChainAsync } = useSwitchChain();
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isActionPending = useRef(false);
  const actionIdRef = useRef(0);

  useEffect(() => {
    setError(null);
  }, [isConnected, activeConnector?.uid, chainId]);

  const handleWalletAction = useCallback(
    async (action: EthereumAction) => {
      if (isActionPending.current) return;

      isActionPending.current = true;
      const actionId = ++actionIdRef.current;
      setIsPending(true);
      setError(null);

      try {
        if (action === "disconnect") {
          await disconnectAsync();
        } else {
          if (!isConnected) throw new Error("Ethereum wallet is disconnected.");
          await switchChainAsync({ chainId: ETHEREUM_CHAIN.id });
        }
      } catch (error) {
        if (actionId === actionIdRef.current)
          setError(getEthereumErrorMessage(error, action));
      } finally {
        isActionPending.current = false;
        if (actionId === actionIdRef.current) setIsPending(false);
      }
    },
    [disconnectAsync, isConnected, switchChainAsync]
  );

  // RainbowKit offers the connect modal only while no wallet is connected.
  const connect = useCallback(() => {
    setError(null);
    openConnectModal?.();
  }, [openConnectModal]);
  const resetError = useCallback(() => {
    actionIdRef.current += 1;
    setIsPending(false);
    setError(null);
  }, []);
  const signOut = useCallback(
    () => handleWalletAction("disconnect"),
    [handleWalletAction]
  );
  const switchNetwork = useCallback(
    () => handleWalletAction("switchNetwork"),
    [handleWalletAction]
  );

  return { connect, signOut, switchNetwork, resetError, isPending, error };
}
