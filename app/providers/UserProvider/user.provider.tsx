import React, {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

// consts
import {
  ADMIN_ADDRESSES,
  DEFAULT_USER,
  DEFAULT_USER_TZKT_TOKENS,
} from "./helpers/user.consts";

// hooks
import { useUserApi } from "./hooks/useUserApi";

import {
  UserContext,
  UserContextStateType,
  UserTzKtTokenBalances,
} from "./user.provider.types";
import { useWalletContext } from "../WalletProvider/wallet.provider";
import { useAppContext } from "../AppProvider/AppProvider";
import { useUserSockets } from "./helpers/sockets";
import { useTokensContext } from "../TokensProvider/tokens.provider";
import { useQuery } from "@apollo/client/index";
import { USER_ACCOUNT_STATUS_QUERY } from "./queries/user.query";
import { useAuthContext } from "~/providers/AuthProvider/auth.provider";
import { AUTH_EXPIRED_EVENT } from "~/providers/AuthProvider/helpers/auth.events";
import {
  getHasOrdersForAddress,
  getIsKycedForAddress,
} from "./helpers/userStatus.helpers";
import { reloadWhenHidden } from "~/lib/utils/reloadWhenHidden";
import {
  getSessionSyncAction,
  isSessionSyncSettled,
  type SessionSyncSnapshot,
} from "./helpers/sessionSync";
import type { UserAccountStatusQuery } from "~/utils/__generated__/graphql";

export const userContext = React.createContext<UserContext>(undefined!);

type Props = {
  children: React.ReactNode;
};

/**
 * ADJUSTMENTS:
 * 1. on changing user do not reopen socket, just update filter (invoke), currently hadn't found any example of it
 */
export const UserProvider = ({ children }: Props) => {
  const wallet = useWalletContext();
  const {
    identity: walletIdentity,
    isLoading: isWalletLoading,
    phase: walletPhase,
    noWalletReason,
  } = wallet;
  const { IS_WEB } = useAppContext();
  const { tokensMetadata } = useTokensContext();

  const [userCtxState, setUserCtxState] =
    useState<UserContextStateType>(DEFAULT_USER);
  const [userTzktTokens, setUserTzktTokens] = useState<UserTzKtTokenBalances>(
    DEFAULT_USER_TZKT_TOKENS
  );

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const [tzktBalancesLoading, setIsTzktBalancesLoading] = useState(false);
  const [isUserLoading, setUserLoading] = useState(true);
  // The connected wallet's mv1 (Mavryk Wallet or email wallet)
  const accountAddress = walletIdentity?.address ?? null;
  const {
    authenticatedWalletAddress,
    logout,
    login,
    isAuthenticated,
    isAuthLoading,
  } = useAuthContext();
  const authenticatedUserAddress =
    isAuthenticated && authenticatedWalletAddress
      ? authenticatedWalletAddress
      : null;
  // connect → login or an account switch is running: the wallet may already
  // be connected while the RWA session is not there yet
  const [isAuthFlowActive, setIsAuthFlowActive] = useState(false);
  const authFlowCountRef = useRef(0);

  const runAuthFlow = useCallback(async (flow: () => Promise<void>) => {
    authFlowCountRef.current += 1;
    setIsAuthFlowActive(true);

    try {
      await flow();
    } finally {
      authFlowCountRef.current -= 1;
      if (authFlowCountRef.current === 0) setIsAuthFlowActive(false);
    }
  }, []);

  // open socket for tzkt without listeners, cuz don't have user address to subscribe

  // handle user sockets connection | updates | disconnect
  const {
    loadInitialTzktTokensForNewlyConnectedUser,
    tzktSocket,
    setTzktSocket,
  } = useUserSockets({
    setIsTzktBalancesLoading,
    setUserCtxState,
    setUserTzktTokens,
    userAddress: authenticatedUserAddress,
  });

  // user hook used ONLY inside user provider
  // returns methods to communicate with wallet and get data about account
  // as well as tzkt sockets
  const { connect, signOut, changeUser } = useUserApi({
    wallet,
    setUserLoading,
    setUserCtxState,
    tzktSocket,
    setTzktSocket,
  });
  /**
   * Signs in to RWA with the wallet this tab just connected. If that fails
   * (e.g. the signature was declined), the wallet goes too, shared state
   * included, so it is not restored on every load without a session.
   */
  const loginOrDropWallet = useCallback(async () => {
    try {
      await login();
    } catch (error) {
      await signOut({ keepProviderSession: true });
      throw error;
    }
  }, [login, signOut]);

  const switchAccount = useCallback(
    () =>
      runAuthFlow(async () => {
        await changeUser();
        await loginOrDropWallet();
      }),
    [changeUser, loginOrDropWallet, runAuthFlow]
  );

  const connectAndLogin = useCallback(
    () =>
      runAuthFlow(async () => {
        await connect();
        await loginOrDropWallet();
      }),
    [connect, loginOrDropWallet, runAuthFlow]
  );

  /**
   * Connects with `connectWallet` (e.g. the email wallet's code check), then
   * signs in to RWA with the connected wallet. A step that returns false did
   * not connect (e.g. an email is needed first): no sign-in then.
   */
  const connectWithWallet = useCallback(
    (connectWallet: () => Promise<unknown>) =>
      runAuthFlow(async () => {
        if ((await connectWallet()) === false) return;
        await loginOrDropWallet();
      }),
    [loginOrDropWallet, runAuthFlow]
  );

  /**
   * Signs out of the wallet and RWA. The Sign out button ends the Dynamic
   * session too; switching wallets keeps it (keepProviderSession).
   */
  const disconnectAndLogout = useCallback(
    (options: { keepProviderSession?: boolean } = {}) =>
      // As an auth flow: between the two steps the RWA session has no wallet,
      // and the session sync must not log it out a second time
      runAuthFlow(async () => {
        await signOut(options);
        await logout();
      }),
    [logout, runAuthFlow, signOut]
  );

  // The wallet provider restores the previous session on load
  useEffect(() => {
    setUserLoading(isWalletLoading);
  }, [isWalletLoading]);

  useEffect(() => {
    if (isAuthLoading) return;

    if (!authenticatedUserAddress) {
      setUserCtxState(DEFAULT_USER);
      setUserTzktTokens(DEFAULT_USER_TZKT_TOKENS);
      return;
    }

    setUserCtxState((prev) => {
      if (prev.userAddress === authenticatedUserAddress) return prev;

      return {
        ...prev,
        userAddress: authenticatedUserAddress,
        isAdmin: ADMIN_ADDRESSES[authenticatedUserAddress],
        isKyced: false,
        hasOrders: false,
        userTokensBalances: {},
      };
    });

    setUserTzktTokens((prev) =>
      prev.userAddress === authenticatedUserAddress
        ? prev
        : DEFAULT_USER_TZKT_TOKENS
    );
  }, [authenticatedUserAddress, isAuthLoading]);

  useEffect(() => {
    if (authenticatedUserAddress) {
      (async function () {
        await loadInitialTzktTokensForNewlyConnectedUser({
          userAddress: authenticatedUserAddress,
          tokensMetadata,
          isUsingLoader: false,
        });
      })();
    }
  }, [
    authenticatedUserAddress,
    loadInitialTzktTokensForNewlyConnectedUser,
    tokensMetadata,
  ]);

  const {
    data: userAccountStatusData,
    loading: isUserAccountStatusLoading,
    error: userAccountStatusError,
    refetch: refetchUserAccountStatusQuery,
  } = useQuery(USER_ACCOUNT_STATUS_QUERY, {
    variables: { address: authenticatedUserAddress ?? "" },
    skip: !authenticatedUserAddress,
    fetchPolicy: "network-only",
  });

  useEffect(() => {
    if (userAccountStatusError)
      console.log(userAccountStatusError, "USER_ACCOUNT_STATUS_QUERY");
  }, [userAccountStatusError]);

  const updateUserAccountStatus = useCallback(
    (data: UserAccountStatusQuery | undefined) => {
      if (!authenticatedUserAddress || !data) return;

      const isKyced = getIsKycedForAddress(data, authenticatedUserAddress);
      const hasOrders = getHasOrdersForAddress(data, authenticatedUserAddress);

      setUserCtxState((prev) => {
        if (
          prev.userAddress !== authenticatedUserAddress ||
          (prev.isKyced === isKyced && prev.hasOrders === hasOrders)
        )
          return prev;

        return {
          ...prev,
          isKyced,
          hasOrders,
        };
      });
    },
    [authenticatedUserAddress]
  );

  const refetchUserAccountStatus = useCallback(async () => {
    if (!authenticatedUserAddress) return;

    const { data } = await refetchUserAccountStatusQuery({
      address: authenticatedUserAddress,
    });

    updateUserAccountStatus(data);
  }, [
    authenticatedUserAddress,
    refetchUserAccountStatusQuery,
    updateUserAccountStatus,
  ]);

  const refetchUserBalances = useCallback(async () => {
    if (!authenticatedUserAddress) return;

    await loadInitialTzktTokensForNewlyConnectedUser({
      userAddress: authenticatedUserAddress,
      tokensMetadata,
      isUsingLoader: false,
    });
  }, [
    authenticatedUserAddress,
    loadInitialTzktTokensForNewlyConnectedUser,
    tokensMetadata,
  ]);

  useEffect(() => {
    updateUserAccountStatus(userAccountStatusData);
  }, [updateUserAccountStatus, userAccountStatusData]);

  useEffect(() => {
    if (!IS_WEB) return;

    // The RWA session ended (expired or signed out in another tab): drop the
    // wallet here but keep the Dynamic session, so signing in needs no code
    const onAuthExpired = () => {
      // A sign-in running here makes a new session: another tab's sign-out
      // (e.g. it lost the wallet this sign-in replaces) must not undo it
      if (authFlowCountRef.current > 0) return;
      // Shared state (Mavryk Wallet's active account, the saved wallet
      // choice) is left alone: clearing it would sign out every other tab
      void signOut({ keepProviderSession: true, keepSharedState: true });
    };

    window.addEventListener(AUTH_EXPIRED_EVENT, onAuthExpired);

    return () => {
      window.removeEventListener(AUTH_EXPIRED_EVENT, onAuthExpired);
    };
  }, [IS_WEB, signOut]);

  // This tab's state at the previous settled sync check
  const previousSyncRef = useRef<SessionSyncSnapshot | null>(null);
  // Another tab signed in while this one had no wallet: reload unseen to
  // pick it up
  const [shouldReloadForOtherTab, setShouldReloadForOtherTab] = useState(false);

  useEffect(() => {
    const input = {
      isWeb: IS_WEB,
      isAuthLoading,
      isAuthenticated,
      isAuthFlowActive,
      isWalletBusy: walletPhase === "restoring" || walletPhase === "connecting",
      accountAddress,
      authenticatedWalletAddress,
      noWalletReason,
      previous: previousSyncRef.current,
    };

    if (!isSessionSyncSettled(input)) return;

    const action = getSessionSyncAction(input);
    // A released wallet counts as gone already, so the next check does not
    // take its absence for a lost wallet
    previousSyncRef.current = {
      accountAddress: action === "release-wallet" ? null : accountAddress,
      authenticatedWalletAddress,
    };
    // Once due, the reload stays due: whatever happens meanwhile, the reload
    // reads the current state
    if (action === "reload-tab" || action === "release-wallet") {
      setShouldReloadForOtherTab(true);
    }

    if (action === "release-wallet") {
      void signOut({ keepProviderSession: true, keepSharedState: true });
    } else if (action === "disconnect-wallet") {
      // The wallet may have come from another tab mid sign-in (Beacon's
      // active account is shared): drop it here only. A failed sign-in in
      // this tab clears the shared state itself (loginOrDropWallet).
      void signOut({ keepProviderSession: true, keepSharedState: true });
    } else if (action === "logout-rwa") {
      void logout();
    }
  }, [
    IS_WEB,
    accountAddress,
    authenticatedWalletAddress,
    isAuthFlowActive,
    isAuthLoading,
    isAuthenticated,
    logout,
    noWalletReason,
    signOut,
    walletPhase,
  ]);

  useEffect(() => {
    if (!shouldReloadForOtherTab) return;

    return reloadWhenHidden();
  }, [shouldReloadForOtherTab]);

  const providerValue = useMemo(() => {
    const isLoading =
      isUserLoading || tzktBalancesLoading || isUserAccountStatusLoading;

    return {
      ...userCtxState,
      userTokensBalances: {
        ...userCtxState.userTokensBalances,
        ...(userCtxState.userAddress === userTzktTokens.userAddress
          ? userTzktTokens.tokens
          : {}),
      },
      isLoading,
      connect: connectAndLogin,
      connectWithWallet,
      refetchUserAccountStatus,
      refetchUserBalances,
      signOut: disconnectAndLogout,
      changeUser: switchAccount,
    };
  }, [
    isUserLoading,
    tzktBalancesLoading,
    isUserAccountStatusLoading,
    userCtxState,
    userTzktTokens.userAddress,
    userTzktTokens.tokens,
    connectAndLogin,
    connectWithWallet,
    refetchUserAccountStatus,
    refetchUserBalances,
    disconnectAndLogout,
    switchAccount,
  ]);

  return (
    <userContext.Provider value={providerValue}>
      {children}
    </userContext.Provider>
  );
};

export const useUserContext = () => {
  const context = useContext(userContext);

  if (!context) {
    throw new Error("userContext should be used within UserProvider");
  }

  return context;
};

export default UserProvider;
