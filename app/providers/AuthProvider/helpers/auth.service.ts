import { isAxiosError } from "axios";

import {
  AuthRefreshRequest,
  AuthRefreshResponse,
} from "~/providers/AuthProvider/auth.provider.types";
import {
  clearAuthTokensFromStorage,
  getAuthTokensFromStorage,
  setAuthTokensToStorage,
} from "~/providers/AuthProvider/helpers/storage";
import { rwaApi, refreshUrl } from "~/lib/apis/rwa/client";
import { AuthRefreshResponseSchema } from "~/providers/AuthProvider/helpers/auth.schema";
import { emitAuthExpiredEvent } from "~/providers/AuthProvider/helpers/auth.events";
import {
  AUTH_LOGOUT_EVENT,
  AUTH_TOKENS_UPDATED_EVENT,
  emitAuthSyncEvent,
} from "~/providers/AuthProvider/helpers/auth-sync.helpers";

let refreshPromise: Promise<string> | null = null;

/** The API's message for a refresh token another tab has just rotated */
const ALREADY_ROTATED_MESSAGE = "refresh token already rotated";
/** How long to wait for that tab to store the new pair */
const ROTATED_PAIR_WAIT_MS = 3_000;
const ROTATED_PAIR_POLL_MS = 100;

const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * The pair another tab stored after rotating `sentRefreshToken`, or null.
 * With `wait` (the API said "already rotated") it gives that tab a moment.
 */
async function readPairRotatedElsewhere(
  sentRefreshToken: string,
  wait: boolean
): Promise<AuthRefreshResponse | null> {
  const deadline = Date.now() + (wait ? ROTATED_PAIR_WAIT_MS : 0);

  for (;;) {
    const { accessToken, refreshToken } = await getAuthTokensFromStorage();

    if (accessToken && refreshToken && refreshToken !== sentRefreshToken) {
      return { accessToken, refreshToken };
    }
    if (Date.now() >= deadline) return null;

    await sleep(ROTATED_PAIR_POLL_MS);
  }
}

/**
 * How a failed refresh ends (API v0.25.0):
 * - 401 after another tab rotated the token: use the pair it stored
 * - 400 / 401 otherwise (expired, signed out, reuse): the session is over
 * - anything else (503, network): the session stays; the caller may retry
 */
async function recoverFromRefreshError(
  error: unknown,
  sentRefreshToken: string
): Promise<AuthRefreshResponse> {
  const status = isAxiosError(error) ? error.response?.status : undefined;

  if (status === 401) {
    const data: unknown = isAxiosError(error) ? error.response?.data : null;
    const isAlreadyRotated =
      typeof data === "object" &&
      data !== null &&
      (data as { error?: unknown }).error === ALREADY_ROTATED_MESSAGE;
    const pair = await readPairRotatedElsewhere(
      sentRefreshToken,
      isAlreadyRotated
    );

    if (pair) return pair;
  }

  if (status === 400 || status === 401) {
    await clearTokensAndExpireSession();
  }

  throw error;
}

async function clearTokensAndExpireSession() {
  await clearAuthTokensFromStorage();
  emitAuthSyncEvent(AUTH_LOGOUT_EVENT);
  emitAuthExpiredEvent();
}

export async function clearAuthSession() {
  await clearAuthTokensFromStorage();
  emitAuthSyncEvent(AUTH_LOGOUT_EVENT);
}

export async function refreshAuthTokens(params: AuthRefreshRequest = {}) {
  const { refreshToken: storedRefreshToken } = await getAuthTokensFromStorage();
  const refreshToken = params.refreshToken ?? storedRefreshToken;

  if (!refreshToken) {
    await clearTokensAndExpireSession();
    throw new Error("No refresh token in storage");
  }

  try {
    const { data } = await rwaApi.post<AuthRefreshResponse>(refreshUrl, {
      refreshToken,
    });

    const parsed = AuthRefreshResponseSchema.parse(data);
    await setAuthTokensToStorage({
      accessToken: parsed.accessToken,
      refreshToken: parsed.refreshToken,
    });
    emitAuthSyncEvent(AUTH_TOKENS_UPDATED_EVENT);

    return parsed;
  } catch (error) {
    return recoverFromRefreshError(error, refreshToken);
  }
}

export class AuthService {
  static async refreshAccessToken(): Promise<string> {
    if (!refreshPromise) {
      refreshPromise = refreshAuthTokens()
        .then((response) => response.accessToken)
        .finally(() => {
          refreshPromise = null;
        });
    }

    return refreshPromise;
  }
}
