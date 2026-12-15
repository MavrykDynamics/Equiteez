import { AxiosError, AxiosHeaders } from "axios";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  post: vi.fn(),
  tokens: {} as { accessToken?: string | null; refreshToken?: string | null },
  expired: vi.fn(),
}));

vi.mock("~/lib/apis/rwa/client", () => ({
  rwaApi: { post: mocks.post },
  refreshUrl: "/auth/refresh",
}));
vi.mock("~/providers/AuthProvider/helpers/storage", () => ({
  getAuthTokensFromStorage: async () => ({ ...mocks.tokens }),
  setAuthTokensToStorage: async (tokens: typeof mocks.tokens) => {
    mocks.tokens = { ...mocks.tokens, ...tokens };
  },
  clearAuthTokensFromStorage: async () => {
    mocks.tokens = { accessToken: null, refreshToken: null };
  },
}));
vi.mock("~/providers/AuthProvider/helpers/auth-sync.helpers", () => ({
  AUTH_LOGOUT_EVENT: "LOGOUT",
  AUTH_TOKENS_UPDATED_EVENT: "TOKENS_UPDATED",
  emitAuthSyncEvent: vi.fn(),
}));
vi.mock("~/providers/AuthProvider/helpers/auth.events", () => ({
  emitAuthExpiredEvent: mocks.expired,
}));

import { refreshAuthTokens } from "./auth.service";

const httpError = (status: number, error?: string) =>
  new AxiosError("failed", undefined, undefined, undefined, {
    status,
    statusText: "",
    data: error ? { error, code: "unauthorized" } : {},
    headers: {},
    config: { headers: new AxiosHeaders() },
  });

beforeEach(() => {
  vi.useRealTimers();
  mocks.post.mockReset();
  mocks.expired.mockReset();
  mocks.tokens = { accessToken: "a1", refreshToken: "r1" };
});

describe("refreshAuthTokens", () => {
  it("stores the rotated pair", async () => {
    mocks.post.mockResolvedValue({
      data: { accessToken: "a2", refreshToken: "r2" },
    });

    await expect(refreshAuthTokens()).resolves.toEqual({
      accessToken: "a2",
      refreshToken: "r2",
    });
    expect(mocks.tokens).toEqual({ accessToken: "a2", refreshToken: "r2" });
  });

  it("uses the pair another tab stored after rotating the same token", async () => {
    mocks.post.mockImplementation(async () => {
      // The other tab won the rotation and stores its pair a moment later
      setTimeout(() => {
        mocks.tokens = { accessToken: "a2", refreshToken: "r2" };
      }, 150);
      throw httpError(401, "refresh token already rotated");
    });

    await expect(refreshAuthTokens()).resolves.toEqual({
      accessToken: "a2",
      refreshToken: "r2",
    });
    expect(mocks.expired).not.toHaveBeenCalled();
  });

  it("signs out on a 401 for a signed-out session", async () => {
    mocks.post.mockRejectedValue(httpError(401, "session signed out"));

    await expect(refreshAuthTokens()).rejects.toThrow();
    expect(mocks.tokens.refreshToken).toBeNull();
    expect(mocks.expired).toHaveBeenCalledOnce();
  });

  it("signs out when the other tab never stores a new pair", async () => {
    vi.useFakeTimers();
    mocks.post.mockRejectedValue(
      httpError(401, "refresh token already rotated")
    );

    const result = refreshAuthTokens();
    const assertion = expect(result).rejects.toThrow();
    await vi.advanceTimersByTimeAsync(3_100);
    await assertion;
    expect(mocks.expired).toHaveBeenCalledOnce();
  });

  it("keeps the session when the service is unavailable", async () => {
    mocks.post.mockRejectedValue(httpError(503));

    await expect(refreshAuthTokens()).rejects.toThrow();
    expect(mocks.tokens).toEqual({ accessToken: "a1", refreshToken: "r1" });
    expect(mocks.expired).not.toHaveBeenCalled();
  });

  it("keeps the session on a network error", async () => {
    mocks.post.mockRejectedValue(new AxiosError("Network Error"));

    await expect(refreshAuthTokens()).rejects.toThrow("Network Error");
    expect(mocks.tokens.refreshToken).toBe("r1");
    expect(mocks.expired).not.toHaveBeenCalled();
  });
});
