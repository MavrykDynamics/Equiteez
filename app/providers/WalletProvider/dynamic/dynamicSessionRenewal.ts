/**
 * Keeps an active user's Dynamic session from expiring.
 *
 * Dynamic's token lives as long as the dashboard says (2 hours by default)
 * and the SDK signs the user out when it expires: it never renews it while
 * the token is kept in localStorage. Renewing gives a token for the same
 * session that expires that long from now, until the session's renewal
 * window ends (30 days from sign-in).
 *
 * A session is renewed shortly before it expires, and only when the user did
 * something in this tab since it was last renewed: an idle session still ends.
 * Other tabs renew theirs when they hear of it (dynamicTabSync.ts).
 */

/** How long before expiry the session is renewed */
export const RENEW_BEFORE_EXPIRY_MS = 5 * 60_000;
/**
 * After a renewal failed for a passing reason (no connection, a server
 * error), try again this much later while the session is still valid
 */
export const RENEW_RETRY_MS = 30_000;
// setTimeout overflows past ~24.8 days; a longer wait is checked again
const MAX_TIMER_MS = 24 * 60 * 60_000;

const ACTIVITY_EVENTS = ["pointerdown", "keydown", "wheel", "touchstart"];

type ActivityTarget = Pick<
  EventTarget,
  "addEventListener" | "removeEventListener"
>;

export type DynamicSessionRenewal = {
  /** Renews now, whether or not the user was active (another tab renewed) */
  renewNow: () => Promise<void>;
  /** Call when the session changed (sign-in, sign-out, renewal) */
  handleSessionChanged: () => void;
  stop: () => void;
};

export function keepDynamicSessionAlive({
  getSessionExpiresAt,
  getRenewableUntil,
  renew,
  onRenewError,
  isRetryable,
  activityTarget = window,
  now = Date.now,
}: {
  getSessionExpiresAt: () => Date | null;
  getRenewableUntil: () => Date | null;
  renew: () => Promise<void>;
  onRenewError: (error: unknown) => void;
  /** False when Dynamic refused the renewal (e.g. a revoked session) */
  isRetryable: (error: unknown) => boolean;
  activityTarget?: ActivityTarget;
  now?: () => number;
}): DynamicSessionRenewal {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let renewing: Promise<void> | null = null;
  let isStopped = false;
  // The user did something here since the session was last renewed
  let hasActivity = false;
  // A renewal failed: the retry runs whether or not the user is active,
  // since one asked by another tab had no activity here to wait for
  let shouldRetry = false;
  // Dynamic refused to renew this session: asking again cannot help
  let isRefused = false;
  // The session the activity belongs to
  let knownExpiresAt = getSessionExpiresAt()?.getTime() ?? null;

  const clearTimer = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  };

  const isDue = (expiresAt: number) =>
    now() >= expiresAt - RENEW_BEFORE_EXPIRY_MS;

  const canRenew = () => {
    const expiresAt = getSessionExpiresAt()?.getTime();
    const renewableUntil = getRenewableUntil()?.getTime();

    if (isRefused) return false;
    if (expiresAt === undefined || expiresAt <= now()) return false;

    return renewableUntil === undefined || now() < renewableUntil;
  };

  const schedule = (delay?: number) => {
    clearTimer();
    if (isStopped) return;

    const expiresAt = getSessionExpiresAt()?.getTime();

    if (expiresAt === undefined) return;

    const untilDue = expiresAt - RENEW_BEFORE_EXPIRY_MS - now();

    timer = setTimeout(
      handleTimer,
      Math.min(Math.max(delay ?? untilDue, 0), MAX_TIMER_MS)
    );
  };

  const renewNow = (): Promise<void> => {
    if (isStopped || !canRenew()) return Promise.resolve();

    renewing ??= renew()
      .then(() => {
        hasActivity = false;
        shouldRetry = false;
        knownExpiresAt = getSessionExpiresAt()?.getTime() ?? null;
        schedule();
      })
      .catch((error: unknown) => {
        onRenewError(error);
        if (!isRetryable(error)) {
          // The session ends at its expiry, or sooner when the SDK finds it
          // revoked
          isRefused = true;
          return;
        }
        shouldRetry = true;
        schedule(RENEW_RETRY_MS);
      })
      .finally(() => {
        renewing = null;
      });

    return renewing;
  };

  function handleTimer() {
    timer = null;

    const expiresAt = getSessionExpiresAt()?.getTime();

    if (expiresAt === undefined) return;
    if (shouldRetry) {
      void renewNow();
      return;
    }
    if (!isDue(expiresAt)) {
      schedule();
      return;
    }
    // Idle: the first activity before expiry renews (handleActivity)
    if (hasActivity) void renewNow();
  }

  const handleActivity = () => {
    hasActivity = true;

    const expiresAt = getSessionExpiresAt()?.getTime();

    if (expiresAt !== undefined && isDue(expiresAt) && timer === null) {
      void renewNow();
    }
  };

  const handleSessionChanged = () => {
    const expiresAt = getSessionExpiresAt()?.getTime() ?? null;

    if (expiresAt === knownExpiresAt) return;
    knownExpiresAt = expiresAt;
    hasActivity = false;
    shouldRetry = false;
    isRefused = false;
    schedule();
  };

  ACTIVITY_EVENTS.forEach((event) =>
    activityTarget.addEventListener(event, handleActivity, {
      capture: true,
      passive: true,
    })
  );
  schedule();

  return {
    renewNow,
    handleSessionChanged,
    stop: () => {
      isStopped = true;
      clearTimer();
      ACTIVITY_EVENTS.forEach((event) =>
        activityTarget.removeEventListener(event, handleActivity, {
          capture: true,
        })
      );
    },
  };
}
