import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  keepDynamicSessionAlive,
  RENEW_BEFORE_EXPIRY_MS,
  RENEW_RETRY_MS,
  type DynamicSessionRenewal,
} from "./dynamicSessionRenewal";

const TWO_HOURS = 2 * 3_600_000;
const THIRTY_DAYS = 30 * 24 * 3_600_000;

let renewal: DynamicSessionRenewal | null = null;

/** A session that expires in two hours and can be renewed for 30 days */
function start({
  renewableFor = THIRTY_DAYS,
  renew = null as (() => Promise<void>) | null,
} = {}) {
  const session = {
    expiresAt: new Date(Date.now() + TWO_HOURS) as Date | null,
    renewableUntil: new Date(Date.now() + renewableFor) as Date | null,
  };
  const activityTarget = new EventTarget();
  const onRenewError = vi.fn();
  const isRetryable = vi.fn(
    (error: unknown) =>
      !(error instanceof Error && error.message === "Invalid session")
  );
  const renewSpy = vi.fn(
    renew ??
      (async () => {
        session.expiresAt = new Date(Date.now() + TWO_HOURS);
      })
  );

  renewal = keepDynamicSessionAlive({
    getSessionExpiresAt: () => session.expiresAt,
    getRenewableUntil: () => session.renewableUntil,
    renew: renewSpy,
    onRenewError,
    isRetryable,
    activityTarget,
  });

  return {
    session,
    renew: renewSpy,
    onRenewError,
    act: () => activityTarget.dispatchEvent(new Event("pointerdown")),
  };
}

/** Moves time to just before the session would be renewed */
const UNTIL_DUE = TWO_HOURS - RENEW_BEFORE_EXPIRY_MS;

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  renewal?.stop();
  renewal = null;
  vi.useRealTimers();
});

describe("keepDynamicSessionAlive", () => {
  it("renews an active user's session shortly before it expires", async () => {
    const { session, renew, act } = start();
    const firstExpiry = session.expiresAt!.getTime();

    act();
    await vi.advanceTimersByTimeAsync(UNTIL_DUE - 1);
    expect(renew).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    expect(renew).toHaveBeenCalledTimes(1);
    expect(session.expiresAt!.getTime()).toBeGreaterThan(firstExpiry);
  });

  it("keeps renewing while the user stays active", async () => {
    const { renew, act } = start();

    act();
    await vi.advanceTimersByTimeAsync(UNTIL_DUE);
    act();
    await vi.advanceTimersByTimeAsync(TWO_HOURS);

    expect(renew).toHaveBeenCalledTimes(2);
  });

  it("lets an idle session expire", async () => {
    const { renew } = start();

    await vi.advanceTimersByTimeAsync(TWO_HOURS);

    expect(renew).not.toHaveBeenCalled();
  });

  it("asks activity since the last renewal, not ever", async () => {
    const { renew, act } = start();

    act();
    await vi.advanceTimersByTimeAsync(UNTIL_DUE);
    expect(renew).toHaveBeenCalledTimes(1);

    // Idle through the renewed session
    await vi.advanceTimersByTimeAsync(TWO_HOURS);
    expect(renew).toHaveBeenCalledTimes(1);
  });

  it("renews at once when an idle user comes back before expiry", async () => {
    const { renew, act } = start();

    await vi.advanceTimersByTimeAsync(UNTIL_DUE + 60_000);
    expect(renew).not.toHaveBeenCalled();

    act();
    await vi.advanceTimersByTimeAsync(0);
    expect(renew).toHaveBeenCalledTimes(1);
  });

  it("does not renew past the session's renewal window", async () => {
    const { renew, act } = start({ renewableFor: UNTIL_DUE - 1 });

    act();
    await vi.advanceTimersByTimeAsync(UNTIL_DUE);

    expect(renew).not.toHaveBeenCalled();
  });

  it("reports a failed renewal and tries again while the session is valid", async () => {
    let fails = true;
    const { session, renew, onRenewError, act } = start({
      renew: async () => {
        if (fails) throw new Error("Network error");
        session.expiresAt = new Date(Date.now() + TWO_HOURS);
      },
    });

    act();
    await vi.advanceTimersByTimeAsync(UNTIL_DUE);
    expect(renew).toHaveBeenCalledTimes(1);
    expect(onRenewError).toHaveBeenCalledWith(new Error("Network error"));

    fails = false;
    await vi.advanceTimersByTimeAsync(RENEW_RETRY_MS);
    expect(renew).toHaveBeenCalledTimes(2);
    expect(onRenewError).toHaveBeenCalledTimes(1);
  });

  it("retries a failed renewal asked by another tab without waiting for activity", async () => {
    let fails = true;
    const { session, renew, onRenewError } = start({
      renew: async () => {
        if (fails) throw new Error("Network error");
        session.expiresAt = new Date(Date.now() + TWO_HOURS);
      },
    });

    await renewal!.renewNow();
    expect(onRenewError).toHaveBeenCalledTimes(1);

    fails = false;
    await vi.advanceTimersByTimeAsync(RENEW_RETRY_MS);
    expect(renew).toHaveBeenCalledTimes(2);
    expect(onRenewError).toHaveBeenCalledTimes(1);
  });

  it("stops asking once Dynamic refuses the renewal, until the next sign-in", async () => {
    const { session, renew, onRenewError, act } = start({
      renew: async () => {
        throw new Error("Invalid session");
      },
    });

    act();
    await vi.advanceTimersByTimeAsync(UNTIL_DUE);
    expect(renew).toHaveBeenCalledTimes(1);
    expect(onRenewError).toHaveBeenCalledTimes(1);

    // Neither the retry delay, activity nor another tab asks again
    await vi.advanceTimersByTimeAsync(RENEW_RETRY_MS);
    act();
    await renewal!.renewNow();
    expect(renew).toHaveBeenCalledTimes(1);

    // A new sign-in is a new session
    session.expiresAt = new Date(Date.now() + TWO_HOURS);
    renewal!.handleSessionChanged();
    await renewal!.renewNow();
    expect(renew).toHaveBeenCalledTimes(2);
  });

  it("renews on request whether or not the user was active", async () => {
    const { renew } = start();

    await renewal!.renewNow();

    expect(renew).toHaveBeenCalledTimes(1);
  });

  it("makes one request for renewals asked at the same time", async () => {
    const { renew } = start();

    await Promise.all([renewal!.renewNow(), renewal!.renewNow()]);

    expect(renew).toHaveBeenCalledTimes(1);
  });

  it("does nothing without a session and follows a later sign-in", async () => {
    const { session, renew, act } = start();

    session.expiresAt = null;
    renewal!.handleSessionChanged();
    act();
    await vi.advanceTimersByTimeAsync(TWO_HOURS);
    expect(renew).not.toHaveBeenCalled();
    await renewal!.renewNow();
    expect(renew).not.toHaveBeenCalled();

    session.expiresAt = new Date(Date.now() + TWO_HOURS);
    renewal!.handleSessionChanged();
    act();
    await vi.advanceTimersByTimeAsync(UNTIL_DUE);
    expect(renew).toHaveBeenCalledTimes(1);
  });

  it("stops renewing once stopped", async () => {
    const { renew, act } = start();

    act();
    renewal!.stop();
    await vi.advanceTimersByTimeAsync(TWO_HOURS);

    expect(renew).not.toHaveBeenCalled();
  });
});
