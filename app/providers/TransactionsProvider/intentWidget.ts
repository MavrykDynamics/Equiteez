import type { IntentAttention } from "~/lib/apis/intents";
import {
  getIntentSettlementReceipt,
  hasIntentArrived,
  hasIntentFundingStarted,
  hasIntentFundsObserved,
  isIntentRefunded,
  type IntentRecord,
} from "~/lib/intents/intentOperation";
import {
  getIntentIssueCopy,
  isIntentIssueReview,
} from "~/lib/intents/intentIssue";
import { formatRawAmount, fromRawAmount } from "~/lib/intents/intentCatalog";
import { getIntentNetwork } from "~/lib/intents/intentNetworks";
import { getIntentTokenIcon } from "~/lib/intents/intentAssetIcon";
import {
  transactionWidgetStepLabels,
  type RTransactionWidgetState,
} from "./components/RTransactionWidget/RTransactionWidget";
import type { TransactionWidgetModel } from "./transactionWidget.helpers";

/**
 * Payment Confirmed (the transfer, until 1Click sees it) → Sending To Mavryk
 * (swap, delivery check, sponsored forward) → Complete (Mavryk mint).
 */
export const intentWidgetStepLabels = transactionWidgetStepLabels;

/** Composite widget identity; never collides with a bridge hash/log ID. */
export const getIntentWidgetId = (record: Pick<IntentRecord, "localId">) =>
  `intent:${record.localId}`;

/**
 * A record joins the widget stack once the user committed to it in the
 * wallet, or the backend saw funds. Unfunded, declined or abandoned
 * operations stay in the modal only.
 */
export function isIntentWidgetVisible(record: IntentRecord) {
  if (!record.operationId) return false;
  return (
    hasIntentFundingStarted(record) || hasIntentFundsObserved(record.backend)
  );
}

const withChain = (record: IntentRecord, text: string) =>
  text.replaceAll("{chain}", record.source.networkName);

const support = (record: IntentRecord) =>
  record.operationId
    ? ` Contact support with operation ID ${record.operationId}.`
    : "";

/** Attention overlays that need a person: never encourage a second deposit. */
const reviewAttention = new Set<IntentAttention>([
  "MANUAL_REVIEW",
  "RECONCILE_REQUIRED",
]);

/** Extra copy for non-blocking attention overlays (backend.md §6). */
const attentionCopy: Partial<Record<IntentAttention, string>> = {
  RETRYING: "A step is being retried automatically.",
  SETTLEMENT_TOKEN_PAUSED:
    "Transfers are paused. Your deposit is preserved and continues when they resume.",
  SOURCE_PAUSED:
    "This network is paused. A deposit already made is still tracked.",
  PROVIDER_UNAVAILABLE:
    "1Click is temporarily unavailable. Processing continues when it recovers.",
  REFUND_PENDING: "1Click is preparing a refund to your source wallet.",
};

/**
 * Extra progress copy. A backend `issue` (v0.1.5) names the cause and also
 * reports the delays read off the clock, which raise no attention; the
 * attention overlay is read only for a backend before it. A surplus refunded
 * beside a deposit that goes on is a note.
 */
const withAttention = (record: IntentRecord, description: string) => {
  const { backend } = record;
  if (!backend) return description;
  // Only a waiting issue belongs beside progress. A deposit the wallet sent
  // is still tracked after `NEW_TRANSFER` (e.g. FUNDING_EXPIRED before
  // 1Click reported it), so it never invites a new transfer here.
  const isWaiting =
    backend.issue?.userAction === "WAIT" ||
    backend.issue?.userAction === "UNKNOWN";
  const issueCopy =
    backend.issue && isWaiting ? getIntentIssueCopy(backend.issue) : null;
  const issue = issueCopy
    ? `${withChain(record, issueCopy.description)}${issueCopy.shouldShowOperationId ? support(record) : ""}`
    : attentionCopy[backend.attention];
  const excess =
    backend.refund?.scope === "EXCESS"
      ? withChain(
          record,
          `An excess of ${formatRawAmount(backend.refund.amount, record.source.decimals)} ${record.source.symbol} was reported refunded to your {chain} refund address.`
        )
      : undefined;
  return [description, issue, excess].filter(Boolean).join(" ");
};

/** A backend issue that needs a person; the card offers no second payment. */
const issueReviewState = (
  record: IntentRecord
): { state: RTransactionWidgetState; isTerminal: boolean } | null => {
  const issue = record.backend?.issue;
  if (!issue || !isIntentIssueReview(issue)) return null;
  const copy = getIntentIssueCopy(issue);
  return {
    isTerminal: false,
    state: {
      status: "warning",
      title: copy.title,
      description: `${withChain(record, copy.description)}${support(record)}`,
    },
  };
};

const destinationAmount = (record: IntentRecord) => {
  const settlement = record.backend?.settlement;
  return settlement && settlement.confirmedAmount !== "0"
    ? `${formatRawAmount(settlement.confirmedAmount, record.destination.decimals)} ${record.destination.symbol}`
    : record.destination.symbol;
};

/**
 * Truthful stages. 1Click SUCCESS, EVM WRAPPED and signer votes are never
 * shown as success: only a confirmed backend settlement for the expected
 * Mavryk token, or verified bridge data on the forward identity, completes
 * the card. `isTerminal` means the card may be dismissed.
 */
export function getIntentWidgetState(record: IntentRecord): {
  state: RTransactionWidgetState;
  isTerminal: boolean;
} {
  const backend = record.backend;

  if (hasIntentArrived(record))
    return {
      state: {
        status: "success",
        description: `${destinationAmount(record)} is in your Equiteez wallet.`,
      },
      isTerminal: true,
    };
  if (record.access === "lost")
    return {
      isTerminal: true,
      state: {
        status: "warning",
        title: "Status unavailable",
        description: `This deposit's status can no longer be read from the deposit service. Do not send it again.${support(record)}`,
      },
    };

  if (backend && hasIntentFundsObserved(backend)) {
    if (getIntentSettlementReceipt(record) === "mismatch")
      return {
        isTerminal: true,
        state: {
          status: "warning",
          title: "Check your Mavryk balance",
          description: `The bridge reported a mint that could not be matched to ${record.destination.symbol}.${support(record)}`,
        },
      };
    if (backend.refund && isIntentRefunded(backend))
      return {
        isTerminal: true,
        state: {
          status: "warning",
          title: "Refund reported",
          description: withChain(
            record,
            `1Click reported a refund of ${formatRawAmount(backend.refund.amount, record.source.decimals)} ${record.source.symbol} to ${backend.refund.recipient} on {chain}. This is the provider's report; check your wallet to confirm it arrived.`
          ),
        },
      };
    const issueReview = issueReviewState(record);
    if (issueReview) return issueReview;
    if (
      reviewAttention.has(backend.attention) ||
      backend.delivery.status === "AMBIGUOUS" ||
      backend.delivery.status === "RECONCILE_REQUIRED" ||
      backend.forwarding.status === "RECONCILE_REQUIRED" ||
      backend.settlement.status === "RECONCILE_REQUIRED"
    )
      return {
        isTerminal: false,
        state: {
          status: "warning",
          title: "Deposit under review",
          description: `Your deposit needs a manual check. Do not send another deposit.${support(record)}`,
        },
      };
    // Refunded before 1Click gave the amount, or a code this app does not
    // know that asks to check the refund.
    if (backend.issue?.userAction === "CHECK_REFUND") {
      const copy = getIntentIssueCopy(backend.issue);
      return {
        isTerminal: false,
        state: {
          status: "warning",
          title: copy.title,
          description: `${withChain(record, copy.description)}${copy.shouldShowOperationId ? support(record) : ""}`,
        },
      };
    }
    if (
      backend.issue?.code === "DEPOSIT_INCOMPLETE" ||
      backend.attention === "DEPOSIT_INCOMPLETE"
    )
      return {
        isTerminal: false,
        state: {
          status: "warning",
          title: "Incomplete deposit",
          description:
            backend.issue?.code === "DEPOSIT_INCOMPLETE"
              ? `${getIntentIssueCopy(backend.issue).description}${support(record)}`
              : `1Click received less than the quoted amount. Do not send another deposit.${support(record)}`,
        },
      };
    if (
      backend.phase === "UNKNOWN" ||
      backend.attention === "UNKNOWN" ||
      backend.settlement.status === "UNKNOWN"
    )
      return {
        isTerminal: false,
        state: {
          status: "warning",
          title: "Status not recognised",
          description: `The deposit service reported a status this app does not recognise. Do not send another deposit.${support(record)}`,
        },
      };

    switch (backend.phase) {
      case "WRAPPED":
        return backend.settlement.status === "NOT_TRACKED"
          ? {
              state: {
                status: "progress",
                step: 3,
                description:
                  "Handed to the Mavryk bridge. Tokens will appear in your balance shortly; arrival is not confirmed yet.",
              },
              // Settlement is not observed for this operation; dismissible.
              isTerminal: true,
            }
          : {
              state: {
                status: "progress",
                step: 3,
                description: withAttention(
                  record,
                  "Waiting for Mavryk confirmation."
                ),
              },
              isTerminal: false,
            };
      case "VERIFYING_DELIVERY":
      case "DELIVERY_VERIFIED":
      case "FORWARDING":
        return {
          isTerminal: false,
          state: {
            status: "progress",
            step: 2,
            description: withAttention(
              record,
              backend.phase === "FORWARDING"
                ? "Forwarding to the bridge. The gas is sponsored."
                : backend.phase === "DELIVERY_VERIFIED"
                  ? "Swap delivery verified. Preparing the sponsored forward to the bridge."
                  : "Verifying the swap delivery on the bridge network."
            ),
          },
        };
      default:
        return {
          isTerminal: false,
          state: {
            status: "progress",
            step: 2,
            description: withAttention(
              record,
              backend.providerStatus === "SUCCESS"
                ? "Swap reported complete. Verifying the delivery."
                : backend.providerStatus === "PROCESSING"
                  ? "1Click is swapping your funds."
                  : "Deposit seen by 1Click. Starting the swap."
            ),
          },
        };
    }
  }

  const issueReview = issueReviewState(record);
  if (issueReview) return issueReview;

  switch (record.fundingState) {
    case "prompted":
      return {
        isTerminal: false,
        state: {
          status: "warning",
          title: "Check your wallet",
          description:
            "This transfer was requested in your wallet. If you sent it, tracking continues automatically. Do not send it again.",
        },
      };
    case "unknown":
      return {
        isTerminal: false,
        state: {
          status: "warning",
          title: "Transfer outcome unknown",
          description:
            record.fundingError ??
            "Check your wallet before doing anything else. Tracking continues.",
        },
      };
    case "reverted":
      return {
        isTerminal: true,
        state: {
          status: "warning",
          title: "Transfer failed",
          description:
            record.fundingError ??
            withChain(record, "The transfer failed on {chain}."),
        },
      };
    default:
      return {
        isTerminal: false,
        state:
          backend?.fundingStatus === "EXPIRED"
            ? {
                status: "warning",
                title: "Waiting for 1Click",
                description: `The deposit window closed before 1Click saw your transfer. Do not send it again; a late deposit is still tracked.${support(record)}`,
              }
            : {
                status: "progress",
                step: 1,
                description: withAttention(
                  record,
                  withChain(
                    record,
                    record.fundingState === "external"
                      ? "Waiting for 1Click to detect your deposit on {chain}."
                      : record.fundingState === "confirmed"
                        ? "Transfer confirmed on {chain}. Waiting for 1Click to detect it."
                        : "Waiting for {chain} confirmation."
                  )
                ),
              },
      };
  }
}

/** Explorer link of the wallet funding transaction, when one was sent here. */
export const getIntentFundingUrl = (record: IntentRecord) => {
  const hash = record.sourceHashes.at(-1);
  return hash
    ? getIntentNetwork(record.source.network)?.explorer.tx(hash)
    : undefined;
};

export function toIntentWidget(
  record: IntentRecord
): TransactionWidgetModel | null {
  if (!isIntentWidgetVisible(record)) return null;
  const { state, isTerminal } = getIntentWidgetState(record);
  const id = getIntentWidgetId(record);
  // What arrives on Mavryk, as in the design: the minted amount once
  // confirmed, else the reviewed estimate, else what was sent.
  const confirmed = record.backend?.settlement.confirmedAmount;
  const received =
    confirmed && confirmed !== "0"
      ? confirmed
      : (record.expectedDestinationAmount ?? null);
  const symbol = received ? record.destination.symbol : record.source.symbol;
  // The sent token is not what arrived: the card then shows the description.
  const isSentAmountHidden = !received && state.status === "success";
  return {
    kind: "intent",
    operationId: id,
    presentationId: id,
    backendId: id,
    amount: received
      ? fromRawAmount(received, record.destination.decimals).toFixed()
      : isSentAmountHidden
        ? null
        : fromRawAmount(
            record.request.amountIn,
            record.source.decimals
          ).toFixed(),
    isAmountEstimate: Boolean(received && received !== confirmed),
    symbol,
    tokenIcon: getIntentTokenIcon(symbol),
    recipient: record.request.recipient,
    sourceExplorerUrl: getIntentFundingUrl(record),
    steps: intentWidgetStepLabels,
    state,
    isTerminal,
    isHistorical: false,
  };
}
