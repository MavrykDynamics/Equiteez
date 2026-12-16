import { afterEach, describe, expect, it, vi } from "vitest";

import {
  isDynamicKeyStale,
  doesLogoutReplaceSharedKey,
  isDynamicTabOutdated,
  markDynamicKeyFresh,
  resetDynamicTabSyncForTests,
  watchOtherTabsDynamicSessions,
} from "./dynamicTabSync";

const CHANNEL_NAME = "equiteez:dynamic-session";
const OWN_EXPIRY = 1_800_000_000_000;
const OWN_SESSION = "session-1";
const TWO_HOURS = 2 * 3_600_000;

/**
 * A message as another tab sends it; `sessionId: undefined` is a tab running
 * an older app version
 */
async function announceFromOtherTab(
  sessionExpiresAt: number | null,
  sessionId: string | null | undefined = "other-session"
) {
  const channel = new BroadcastChannel(CHANNEL_NAME);

  channel.postMessage({ tabId: "other-tab", sessionExpiresAt, sessionId });
  channel.close();
  // Delivery is asynchronous
  await new Promise((resolve) => setTimeout(resolve, 20));
}

let stopWatching: () => void = () => undefined;

function watch({
  ownExpiry = OWN_EXPIRY as number | null,
  ownSession = OWN_SESSION as string | null,
  ready = Promise.resolve() as Promise<unknown>,
} = {}) {
  const onOutdated = vi.fn();
  const onSessionRenewed = vi.fn();
  let own = ownExpiry;

  stopWatching = watchOtherTabsDynamicSessions({
    getOwnSessionExpiresAt: () => own,
    getOwnSessionId: () => (own === null ? null : ownSession),
    ready,
    onOutdated,
    onSessionRenewed,
  });
  return {
    onOutdated,
    onSessionRenewed,
    setOwnExpiry: (value: number | null) => {
      own = value;
    },
  };
}

afterEach(() => {
  stopWatching();
  resetDynamicTabSyncForTests();
});

describe("watchOtherTabsDynamicSessions", () => {
  it("ignores another tab that has the same session", async () => {
    const { onOutdated } = watch();

    await announceFromOtherTab(OWN_EXPIRY, OWN_SESSION);

    expect(onOutdated).not.toHaveBeenCalled();
    expect(isDynamicTabOutdated()).toBe(false);
    expect(isDynamicKeyStale()).toBe(false);
  });

  it("renews its own token, without a reload, when another tab renews the same session", async () => {
    const { onOutdated, onSessionRenewed } = watch();

    await announceFromOtherTab(OWN_EXPIRY + TWO_HOURS, OWN_SESSION);

    expect(onSessionRenewed).toHaveBeenCalledTimes(1);
    expect(onOutdated).not.toHaveBeenCalled();
    expect(isDynamicTabOutdated()).toBe(false);
  });

  it("ignores a renewal of the same session that only just follows its own", async () => {
    // Both tabs renewed at nearly the same time: following would ping-pong
    const { onOutdated, onSessionRenewed } = watch();

    await announceFromOtherTab(OWN_EXPIRY + 5_000, OWN_SESSION);
    await announceFromOtherTab(OWN_EXPIRY - TWO_HOURS, OWN_SESSION);

    expect(onSessionRenewed).not.toHaveBeenCalled();
    expect(onOutdated).not.toHaveBeenCalled();
  });

  it("is outdated when another tab has another session", async () => {
    const { onOutdated, onSessionRenewed } = watch();

    await announceFromOtherTab(OWN_EXPIRY + TWO_HOURS, "session-2");

    expect(onOutdated).toHaveBeenCalledTimes(1);
    expect(onSessionRenewed).not.toHaveBeenCalled();
  });

  it("compares only expiries with a tab running an older app version", async () => {
    const { onOutdated, onSessionRenewed } = watch();

    await announceFromOtherTab(OWN_EXPIRY, undefined);
    expect(onOutdated).not.toHaveBeenCalled();

    await announceFromOtherTab(OWN_EXPIRY + TWO_HOURS, undefined);
    expect(onOutdated).toHaveBeenCalledTimes(1);
    expect(onSessionRenewed).not.toHaveBeenCalled();
  });

  it("is outdated, once, when another tab signs in with another session", async () => {
    const { onOutdated } = watch({ ownExpiry: null });

    await announceFromOtherTab(OWN_EXPIRY);
    await announceFromOtherTab(OWN_EXPIRY + 1);

    expect(onOutdated).toHaveBeenCalledTimes(1);
    expect(isDynamicTabOutdated()).toBe(true);
  });

  it("only marks the key stale when another tab signs out, without a reload", async () => {
    // A reloaded tab without a session would replace the key again
    const { onOutdated } = watch();

    await announceFromOtherTab(null);

    expect(onOutdated).not.toHaveBeenCalled();
    expect(isDynamicTabOutdated()).toBe(false);
    expect(isDynamicKeyStale()).toBe(true);

    markDynamicKeyFresh();
    expect(isDynamicKeyStale()).toBe(false);
  });

  it("marks the key stale while signed out when another tab replaces it", async () => {
    watch({ ownExpiry: null });

    await announceFromOtherTab(null);

    expect(isDynamicKeyStale()).toBe(true);
  });

  it("checks the latest message heard while its own SDK was starting once it has its session", async () => {
    let finishStarting: () => void = () => undefined;
    const ready = new Promise<void>((resolve) => {
      finishStarting = resolve;
    });
    const { onOutdated, setOwnExpiry } = watch({ ownExpiry: null, ready });

    // Heard before this tab read its own session
    await announceFromOtherTab(OWN_EXPIRY + 1);
    expect(onOutdated).not.toHaveBeenCalled();

    // It read a session that is not the other tab's
    setOwnExpiry(OWN_EXPIRY);
    finishStarting();
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(onOutdated).toHaveBeenCalledTimes(1);
  });

  it("drops a message heard while starting when it read the same session", async () => {
    let finishStarting: () => void = () => undefined;
    const ready = new Promise<void>((resolve) => {
      finishStarting = resolve;
    });
    const { onOutdated, setOwnExpiry } = watch({ ownExpiry: null, ready });

    await announceFromOtherTab(OWN_EXPIRY, OWN_SESSION);
    setOwnExpiry(OWN_EXPIRY);
    finishStarting();
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(onOutdated).not.toHaveBeenCalled();
    expect(isDynamicKeyStale()).toBe(false);
  });
});

describe("doesLogoutReplaceSharedKey", () => {
  it("is false only when the SDK keeps the key another tab owns", () => {
    expect(doesLogoutReplaceSharedKey("keychain-session-key-mismatch")).toBe(
      false
    );
    expect(doesLogoutReplaceSharedKey("token-expired")).toBe(true);
    expect(doesLogoutReplaceSharedKey("user-intent")).toBe(true);
    expect(doesLogoutReplaceSharedKey(null)).toBe(true);
  });
});
