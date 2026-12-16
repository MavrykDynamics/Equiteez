import React, {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useWalletContext } from "../WalletProvider/wallet.provider";
import { useAppContext } from "../AppProvider/AppProvider";
import {
  AuthChallengeRequest,
  AuthChallengeResponse,
  AuthContext,
  AuthRefreshRequest,
  AuthVerifyRequest,
  AuthVerifyResponse,
} from "~/providers/AuthProvider/auth.provider.types";
import { buildAuthPayloadHex } from "~/providers/AuthProvider/helpers/utils";
import { logoutUrl, rwaApi } from "~/lib/apis/rwa/client";
import {
  getAuthTokensFromStorage,
  getLastNonceFromStorage,
  setAuthTokensToStorage,
  setLastChallengeToStorage,
} from "~/providers/AuthProvider/helpers/storage";
import {
  AuthChallengeResponseSchema,
  AuthVerifyResponseSchema,
} from "~/providers/AuthProvider/helpers/auth.schema";
import {
  AUTH_EXPIRED_EVENT,
  emitAuthExpiredEvent,
} from "~/providers/AuthProvider/helpers/auth.events";
import {
  AUTH_LOGOUT_EVENT,
  AUTH_TOKENS_UPDATED_EVENT,
  emitAuthSyncEvent,
  subscribeToAuthSyncEvents,
} from "~/providers/AuthProvider/helpers/auth-sync.helpers";
import { clearAuthSession } from "~/providers/AuthProvider/helpers/auth.service";
import { clearFreshQueries } from "~/lib/apis/rwa/freshness";
import { getAuthJwtWalletAddress } from "~/providers/AuthProvider/helpers/auth.jwt";

export const authContext = React.createContext<AuthContext>(undefined!);

type Props = {
  children: React.ReactNode;
};

const getAuthenticatedWalletAddress = (accessToken?: string | null) =>
  getAuthJwtWalletAddress(accessToken);

export const AuthProvider = ({ children }: Props) => {
  const { getIdentity, signAuthPayload } = useWalletContext();
  const { IS_WEB } = useAppContext();
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [authenticatedWalletAddress, setAuthenticatedWalletAddress] = useState<
    string | null
  >(null);
  const [isAuthLoading, setIsAuthLoading] = useState(true);

  useEffect(() => {
    (async () => {
      const { accessToken, refreshToken } = await getAuthTokensFromStorage();
      setIsAuthenticated(Boolean(accessToken || refreshToken));
      setAuthenticatedWalletAddress(getAuthenticatedWalletAddress(accessToken));
      setIsAuthLoading(false);
    })();
  }, []);

  useEffect(() => {
    if (!IS_WEB) return;

    const onAuthExpired = () => {
      setIsAuthenticated(false);
      setAuthenticatedWalletAddress(null);
      setIsAuthLoading(false);
    };

    window.addEventListener(AUTH_EXPIRED_EVENT, onAuthExpired);

    return () => {
      window.removeEventListener(AUTH_EXPIRED_EVENT, onAuthExpired);
    };
  }, [IS_WEB]);

  useEffect(() => {
    if (!IS_WEB) return;

    return subscribeToAuthSyncEvents(async (type) => {
      const { accessToken, refreshToken } = await getAuthTokensFromStorage();
      const nextAuthenticated = Boolean(accessToken || refreshToken);

      setIsAuthenticated(nextAuthenticated);
      setAuthenticatedWalletAddress(getAuthenticatedWalletAddress(accessToken));
      setIsAuthLoading(false);

      if (type === AUTH_LOGOUT_EVENT || !nextAuthenticated) {
        emitAuthExpiredEvent();
      }
    });
  }, [IS_WEB]);

  const requestAuthChallenge = useCallback(
    async (params: AuthChallengeRequest) => {
      const { data } = await rwaApi.post<AuthChallengeResponse>(
        "/auth/challenge",
        {
          walletAddress: params.walletAddress,
        }
      );

      const parsed = AuthChallengeResponseSchema.parse(data);
      await setLastChallengeToStorage({
        challenge: parsed.challenge,
        nonce: parsed.nonce,
        expiresAt: parsed.expiresAt,
      });

      return parsed;
    },
    []
  );

  const verifyAuthSignature = useCallback(
    async (payload: AuthVerifyRequest) => {
      const nonce =
        payload.nonce ?? (await getLastNonceFromStorage()) ?? undefined;

      const { data } = await rwaApi.post<AuthVerifyResponse>("/auth/verify", {
        walletAddress: payload.walletAddress,
        publicKey: payload.publicKey,
        nonce,
        signature: payload.signature,
        format: payload.format ?? "micheline_string",
        walletProvider: payload.walletProvider ?? "mavryk_extension",
        deviceInfo: payload.deviceInfo,
      });

      const parsed = AuthVerifyResponseSchema.parse(data);

      await setAuthTokensToStorage({
        accessToken: parsed.accessToken,
        refreshToken: parsed.refreshToken,
      });
      emitAuthSyncEvent(AUTH_TOKENS_UPDATED_EVENT);

      return parsed;
    },
    []
  );

  const logout = useCallback(async (params: AuthRefreshRequest = {}) => {
    clearFreshQueries();

    const { refreshToken: storedRefreshToken } =
      await getAuthTokensFromStorage();
    const refreshToken = params.refreshToken ?? storedRefreshToken;

    try {
      // Works with an expired access token too (API v0.25.0). A body without
      // a token is a 400 that revokes nothing: send none instead.
      await rwaApi.post(logoutUrl, refreshToken ? { refreshToken } : undefined);
    } finally {
      await clearAuthSession();
      setIsAuthenticated(false);
      setAuthenticatedWalletAddress(null);
      setIsAuthLoading(false);
      emitAuthExpiredEvent();
    }
  }, []);

  const login = useCallback(async () => {
    clearFreshQueries();
    setIsAuthLoading(true);

    try {
      if (IS_WEB) {
        const identity = getIdentity();

        if (!identity?.address) {
          await clearAuthSession();
          setIsAuthenticated(false);
          setAuthenticatedWalletAddress(null);
          return;
        }

        const { nonce, challenge } = await requestAuthChallenge({
          walletAddress: identity.address,
        });
        const signedChallenge = await signAuthPayload(
          buildAuthPayloadHex(challenge)
        );

        // The signature proves this exact account: never send it for another
        if (getIdentity()?.epoch !== identity.epoch) {
          throw new Error("Your wallet changed while signing in.");
        }

        const authResponse = await verifyAuthSignature({
          nonce,
          signature: signedChallenge.signature,
          publicKey: signedChallenge.publicKey,
          format: "micheline_string",
          walletAddress: identity.address,
          walletProvider: signedChallenge.walletProvider,
        });
        setAuthenticatedWalletAddress(
          getAuthenticatedWalletAddress(authResponse.accessToken)
        );
        setIsAuthenticated(true);
        return;
      }

      await clearAuthSession();
      setIsAuthenticated(false);
      setAuthenticatedWalletAddress(null);
    } catch (error) {
      await clearAuthSession();
      setIsAuthenticated(false);
      setAuthenticatedWalletAddress(null);
      throw error;
    } finally {
      setIsAuthLoading(false);
    }
  }, [
    IS_WEB,
    getIdentity,
    requestAuthChallenge,
    signAuthPayload,
    verifyAuthSignature,
  ]);

  const providerValue = useMemo(
    () => ({
      logout,
      login,
      authenticatedWalletAddress,
      isAuthenticated,
      isAuthLoading,
    }),
    [logout, login, authenticatedWalletAddress, isAuthenticated, isAuthLoading]
  );

  return (
    <authContext.Provider value={providerValue}>
      {children}
    </authContext.Provider>
  );
};

export const useAuthContext = () => {
  const context = useContext(authContext);

  if (!context) {
    throw new Error("authContext should be used within AuthProvider");
  }

  return context;
};

export default AuthProvider;
