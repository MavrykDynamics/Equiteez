import type { TransactionWidgetModel } from "../../transactionWidget.helpers";

/** Short stage names of a running deposit, shared by the card and the modal. */
export const depositStageLabels = {
  sending: "Confirming your deposit…",
  detected: "Deposit detected…",
  finding: "Finding the best rate…",
  routing: "Routing through NEAR Intents…",
  arriving: "Arriving on Mavryk…",
  confirming: "Confirming on Mavryk…",
} as const;

/** The card knows only the step; the modal reads finer stages. */
export function getWidgetStageLabel({
  kind,
  state,
}: Pick<TransactionWidgetModel, "kind" | "state">): string | undefined {
  if (state.status !== "progress") return undefined;
  if (state.title) return state.title;
  if (state.step === 1) return depositStageLabels.sending;
  if (state.step === 3) return depositStageLabels.confirming;
  return kind === "intent"
    ? depositStageLabels.routing
    : depositStageLabels.arriving;
}
