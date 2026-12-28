import { useCallback, useEffect, useRef, useState } from "react";

import type {
  IntentsDepositController,
  IntentsReview,
} from "~/hooks/useIntentsDeposit";

export type QuoteReview = Extract<
  IntentsReview,
  { phase: "review" | "creating" | "operation" }
>;

type RepricedDeposit = Pick<
  IntentsDepositController,
  | "review"
  | "canReview"
  | "previewStatus"
  | "slippageBps"
  | "cancelReview"
  | "setSlippageBps"
  | "startReview"
>;

/**
 * Price protection changed on the review screen. The controller builds a
 * review from the form, so a change means a new review: the current one is
 * cancelled (nothing was created yet) and a new one starts as soon as the
 * new price is in. `frozenReview` is the old review, to keep on screen in
 * between. When the new price fails, it is dropped and the form shows why.
 */
export function useReviewRepricing(deposit: RepricedDeposit) {
  const {
    review,
    canReview,
    previewStatus,
    slippageBps,
    cancelReview,
    setSlippageBps,
    startReview,
  } = deposit;
  const [frozenReview, setFrozenReview] = useState<QuoteReview | null>(null);
  // Each change is a run; only the last one may start or end the freeze.
  const runRef = useRef(0);
  const isStartedRef = useRef(false);

  const changeSlippage = useCallback(
    (bps: number) => {
      if (bps === slippageBps) return;
      if (!frozenReview && review.phase !== "review") return;
      runRef.current += 1;
      isStartedRef.current = false;
      if (!frozenReview && review.phase === "review") setFrozenReview(review);
      cancelReview();
      setSlippageBps(bps);
    },
    [cancelReview, frozenReview, review, setSlippageBps, slippageBps]
  );

  const cancelRepricing = useCallback(() => {
    runRef.current += 1;
    isStartedRef.current = false;
    setFrozenReview(null);
  }, []);

  useEffect(() => {
    if (!frozenReview) return;
    if (review.phase !== "form") {
      // The new review is in.
      if (isStartedRef.current) cancelRepricing();
      return;
    }
    if (isStartedRef.current) return;
    if (canReview) {
      const run = runRef.current;
      isStartedRef.current = true;
      void startReview().finally(() => {
        // Opened by now, or failed: either way nothing is left to wait for.
        if (run === runRef.current) cancelRepricing();
      });
    } else if (previewStatus === "error" || previewStatus === "idle")
      cancelRepricing();
  }, [
    canReview,
    cancelRepricing,
    frozenReview,
    previewStatus,
    review,
    startReview,
  ]);

  return { frozenReview, changeSlippage, cancelRepricing };
}
