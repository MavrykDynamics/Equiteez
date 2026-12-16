import { useCallback, useEffect, useMemo, useRef } from "react";
import { ADMIN_ADDRESSES } from "./user.consts";
import {
  attachTzktSocketsEventHandlers,
  fetchTzktUserBalances,
  normalizeUserTzktTokensBalances,
  openTzktWebSocket,
} from "./userBalances.helpers";
import { sleep } from "~/lib/utils/sleep";
import { useTokensContext } from "~/providers/TokensProvider/tokens.provider";
import {
  UserContextStateType,
  UserTzKtTokenBalances,
  UserTzktTokensBalancesType,
} from "../user.provider.types";
import { useAppContext } from "~/providers/AppProvider/AppProvider";

// types
import type { HubConnection } from "@microsoft/signalr";
import { TokenMetadata } from "~/lib/metadata";
import type BigNumber from "bignumber.js";

const BALANCES_LOAD_ATTEMPTS = 3;
const BALANCES_RETRY_DELAY_MS = 1000;

type UseUserSocketsType = {
  setIsTzktBalancesLoading: (newLoading: boolean) => void;

  // setters for user data in user provider
  setUserCtxState: React.Dispatch<React.SetStateAction<UserContextStateType>>;
  setUserTzktTokens: React.Dispatch<
    React.SetStateAction<UserTzKtTokenBalances>
  >;
  userAddress: string | null;
};

export const useUserSockets = ({
  setIsTzktBalancesLoading,
  setUserCtxState,
  setUserTzktTokens,
  userAddress,
}: UseUserSocketsType) => {
  const { tokensMetadata } = useTokensContext();
  const { IS_WEB } = useAppContext();

  const tzktSocketRef = useRef<null | HubConnection>(null);
  const tzktSocket = useMemo(() => tzktSocketRef.current, []);
  const setTzktSocket = useCallback(
    (newTzktSocket: signalR.HubConnection | null) =>
      (tzktSocketRef.current = newTzktSocket),
    []
  );

  // Socket handlers read the latest metadata from here, so a metadata update
  // does not reopen the socket
  const tokensMetadataRef = useRef(tokensMetadata);
  tokensMetadataRef.current = tokensMetadata;

  /**
   * update user's tzkt tokens in userProvider context
   */
  const updateUserTzktTokenBalances = useCallback(
    (userAddress: string) => (userTokens: UserTzktTokensBalancesType) => {
      const normalizedTzktUserTokens = normalizeUserTzktTokensBalances({
        indexerData: userTokens,
        userAddress,
        tokensMetadata: tokensMetadataRef.current,
      });
      setUserTzktTokens((prev) =>
        // an update for another account (e.g. a socket of the previous one)
        prev.userAddress !== userAddress
          ? prev
          : {
              ...prev,
              tokens: {
                ...prev.tokens,
                ...normalizedTzktUserTokens,
              },
            }
      );
    },
    [setUserTzktTokens]
  );

  // Only the latest load may write: an older one that resolves later would
  // overwrite fresh balances
  const balancesRequestIdRef = useRef(0);

  /**
   * when user connects wallet or changing wallet we need to load all his tokens from tzkt, cuz ws does not return full tokens, only updated
   */
  const loadInitialTzktTokensForNewlyConnectedUser = useCallback(
    async ({
      userAddress,
      tokensMetadata,
      isUsingLoader = true,
    }: {
      userAddress: string;
      tokensMetadata: StringRecord<TokenMetadata>;
      isUsingLoader?: boolean;
    }) => {
      if (isUsingLoader) setIsTzktBalancesLoading(true);

      setUserCtxState((prev) =>
        prev.userAddress === userAddress
          ? {
              ...prev,
              isAdmin: ADMIN_ADDRESSES[userAddress],
            }
          : prev
      );

      const requestId = ++balancesRequestIdRef.current;
      const isStale = () => requestId !== balancesRequestIdRef.current;

      try {
        // Without metadata every balance is dropped: wait for it (this runs
        // again once it is loaded)
        if (Object.keys(tokensMetadata).length === 0) return;

        let fetchedTokens: StringRecord<BigNumber> | undefined;

        for (let attempt = 0; attempt < BALANCES_LOAD_ATTEMPTS; attempt++) {
          if (attempt > 0) await sleep(BALANCES_RETRY_DELAY_MS * attempt);
          if (isStale()) return;

          fetchedTokens = await fetchTzktUserBalances({
            userAddress,
            tokensMetadata,
          });
          if (fetchedTokens) break;
        }

        if (isStale()) return;

        if (!fetchedTokens) {
          // Keep what is shown rather than replacing it with zeros
          console.error("Couldn't load tzkt balances for", userAddress);
          return;
        }

        const tokens = fetchedTokens;
        setUserTzktTokens((prev) => ({
          userAddress,
          // keep socket updates that arrived during the load
          tokens:
            prev.userAddress === userAddress
              ? { ...prev.tokens, ...tokens }
              : tokens,
        }));
      } finally {
        if (isUsingLoader && !isStale()) setIsTzktBalancesLoading(false);
      }
    },
    [setIsTzktBalancesLoading, setUserCtxState, setUserTzktTokens]
  );

  /**
   * handle tzkt socket close or reconnecting events
   */
  const handleDisconnect = useCallback((error?: Error) => {
    if (error) {
      console.error("tzkt socket disconnected: ", { error });
      // bug(
      //   'Connection to TZKT has been lost, try to reload page',
      //   'TZKT connection'
      // );
    }
  }, []);

  /**
   * handle tzkt socket reconnected event, need to update all tzkt tokens, cuz balances might have changed
   */
  const handleOnReconnected = useCallback(
    async (userAddress: string) => {
      console.log("Connection to TZKT has been resumed", "TZKT connection");
      await sleep(500);
      // const loadingToasterId = loading(
      //   'Updating balances of TZKT tokens...',
      //   'TZKT connection'
      // );
      await loadInitialTzktTokensForNewlyConnectedUser({
        userAddress,
        tokensMetadata: tokensMetadataRef.current,
      });

      await sleep(500);
      // hideToasterMessage(loadingToasterId);
      console.log("TZKT tokens balances has been updated", "TZKT connection");
    },
    [loadInitialTzktTokensForNewlyConnectedUser]
  );

  const attachSocketListeners = useCallback(
    async (tzktSocket: HubConnection, address: string) => {
      attachTzktSocketsEventHandlers({
        userAddress: address,
        handleTokens: updateUserTzktTokenBalances(address),
        tzktSocket,
        handleDisconnect,
        handleOnReconnected,
      });
    },
    [handleDisconnect, handleOnReconnected, updateUserTzktTokenBalances]
  );

  // set socket
  useEffect(() => {
    if (!IS_WEB || !userAddress) return;

    let isCancelled = false;
    let socket: HubConnection | null = null;

    openTzktWebSocket()
      .then((openedSocket) => {
        // the account changed while the socket was opening
        if (isCancelled) {
          void openedSocket.stop();
          return;
        }

        socket = openedSocket;
        tzktSocketRef.current = openedSocket;
        attachSocketListeners(openedSocket, userAddress);
      })
      .catch((e) => console.error(e));

    return () => {
      isCancelled = true;
      void socket?.stop();
      if (tzktSocketRef.current === socket) tzktSocketRef.current = null;
    };
  }, [IS_WEB, userAddress, attachSocketListeners]);

  return {
    loadInitialTzktTokensForNewlyConnectedUser,
    attachSocketListeners,
    tzktSocket,
    setTzktSocket,
  };
};
