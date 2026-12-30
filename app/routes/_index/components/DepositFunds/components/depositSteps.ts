import {
  hasIntentFundsObserved,
  type IntentRecord,
} from "~/lib/intents/intentOperation";
import type { TransactionWidgetModel } from "~/providers/TransactionsProvider/transactionWidget.helpers";
import { depositStageLabels } from "~/providers/TransactionsProvider/components/RTransactionWidget/depositStages";
import { transactionWidgetStepLabels } from "~/providers/TransactionsProvider/components/RTransactionWidget/RTransactionWidget";

export type DepositProcessStatus = "loading" | "success" | "error";
export type DepositStepStatus = DepositProcessStatus | "pending";

export type DepositStatusStep = {
  description: string;
  status: DepositStepStatus;
  title: string;
};

type DepositStepsContext = {
  /** What was sent and where, e.g. "5,000.00 USDC on Base". */
  source: string;
  /** Short name of the running stage; the model's own text without one. */
  stageLabel?: string | null;
  /** Paid from another wallet or an exchange: seen, not sent, by the app. */
  isExternal?: boolean;
};

/** Second line of the steps that are not running, by position. */
const completeDescriptions = [null, "Arrived", "Ready to invest"] as const;

// Presentation mapping only: the provider owns all event/status decisions.
export function getDepositSteps(
  { state, steps = transactionWidgetStepLabels }: TransactionWidgetModel,
  { source, stageLabel, isExternal = false }: DepositStepsContext
): DepositStatusStep[] {
  const currentIndex =
    state.status === "progress"
      ? state.step - 1
      : state.status === "waiting"
        ? 0
        : -1;
  return steps.map((title, index) => {
    const isCurrent = index === currentIndex;
    const status: DepositStepStatus =
      state.status === "success" || index < currentIndex
        ? "success"
        : isCurrent
          ? "loading"
          : "pending";
    const label = index === 0 && isExternal ? "Deposit Received" : title;
    return {
      title:
        isCurrent && state.status === "progress"
          ? (state.title ?? label)
          : label,
      status,
      description:
        status === "success"
          ? (completeDescriptions[index] ?? source)
          : isCurrent
            ? (stageLabel ??
              ("description" in state ? state.description : undefined) ??
              "In progress")
            : index === 0
              ? source
              : currentIndex >= 0 && index === currentIndex + 1 && index > 1
                ? "Almost there"
                : "Waiting",
    };
  });
}

/**
 * The design's short stage names of a running 1Click deposit. Null when the
 * model's own text must be shown: the transfer is not confirmed yet, or the
 * service reported a delay, a partial refund or something unusual.
 */
export function getIntentStageLabel({
  backend,
  fundingState,
}: IntentRecord): string | null {
  if (
    !backend ||
    backend.issue ||
    backend.attention !== "NONE" ||
    backend.refund
  )
    return null;
  switch (backend.phase) {
    case "WRAPPED":
      // Normal before the wrap; after it, nobody is confirming the arrival.
      return backend.settlement.status === "NOT_TRACKED"
        ? null
        : depositStageLabels.confirming;
    case "VERIFYING_DELIVERY":
    case "DELIVERY_VERIFIED":
    case "FORWARDING":
      return depositStageLabels.arriving;
    case "SWAP_IN_PROGRESS":
      return backend.providerStatus === "PROCESSING" ||
        backend.providerStatus === "SUCCESS"
        ? depositStageLabels.routing
        : depositStageLabels.finding;
    case "AWAITING_DEPOSIT":
      // Seen by the service, but the swap has not started.
      return !hasIntentFundsObserved(backend)
        ? null
        : fundingState === "external"
          ? depositStageLabels.detected
          : depositStageLabels.finding;
    default:
      return null;
  }
}

/** Stage names of the direct bridge; step 1 keeps the model's own text. */
export const getBridgeStageLabel = ({ state }: TransactionWidgetModel) =>
  state.status !== "progress" || state.step === 1
    ? null
    : state.step === 2
      ? depositStageLabels.arriving
      : depositStageLabels.confirming;
