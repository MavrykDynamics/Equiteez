/**
 * MVRK-paid orderbook transactions that may still execute. A gasless action
 * must not start next to one: the two cannot deduplicate each other on chain.
 */
import { TERMINAL_PHASES } from "./attempt.types";
import type { AttemptTracking } from "./executor";

/** An operation can no longer be included this long after it was signed. */
const OPERATION_LIFETIME_MS = 2 * 60 * 60 * 1000;

export async function assertNoOpenOrderbookAttempt(
  tracking: AttemptTracking | null | undefined,
  now = Date.now
) {
  if (!tracking) return;

  const hasOpenAttempt = () =>
    tracking.store
      .list(tracking.identity)
      .some(
        (attempt) =>
          attempt.action.startsWith("orderbook.") &&
          !TERMINAL_PHASES.has(attempt.phase) &&
          now() - attempt.createdAt < OPERATION_LIFETIME_MS
      );

  if (!hasOpenAttempt()) return;
  await tracking.reconcile?.();

  if (hasOpenAttempt()) {
    throw new Error(
      "A previous MVRK transaction is still processing. Wait for it to finish before trying again."
    );
  }
}
