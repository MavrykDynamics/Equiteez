import type { IntentIssue, IntentIssueCode } from "~/lib/apis/intents";

/** `WAIT`: info; `NEW_TRANSFER`/`CHECK_REFUND`: warning; support: error. */
export type IntentIssueTone = "info" | "warning" | "error";

export type IntentIssueCopy = {
  title: string;
  /** May hold `{chain}`, the source network's name. */
  description: string;
  tone: IntentIssueTone;
  /**
   * The operation ID belongs with the copy: an operator has to look, or the
   * code is unknown to this app.
   */
  shouldShowOperationId: boolean;
};

type Copy = Pick<IntentIssueCopy, "title" | "description">;

const underReview = (description: string): Copy => ({
  title: "Deposit under review",
  description: `${description} Our team needs to check it. Do not send another deposit.`,
});

/**
 * One line per public `issue.code` (new-status-events.md §6). The transfer
 * screen and the transaction widget read the same table. A `CONTACT_SUPPORT`
 * code never offers a second payment or a replacement.
 */
const issueCopy: Record<Exclude<IntentIssueCode, "UNKNOWN">, Copy> = {
  QUOTE_BELOW_ACCEPTED_MINIMUM: {
    title: "Price moved",
    description:
      "The price moved below the minimum you accepted. Nothing was sent. Review the deposit again for a new price.",
  },
  QUOTE_BELOW_BRIDGE_MINIMUM: {
    title: "Amount too small",
    description:
      "After the swap this amount is below what the bridge accepts. Nothing was sent. Try a larger amount.",
  },
  SOURCE_ASSET_CHANGED: {
    title: "Asset updated",
    description:
      "The details of this asset changed. Nothing was sent. Start a new deposit.",
  },
  SETTLEMENT_ASSET_CHANGED: {
    title: "Token no longer offered",
    description:
      "The token this deposit settles in changed and is no longer offered. Nothing was sent.",
  },
  QUOTE_PREPARATION_EXPIRED: {
    title: "Price not confirmed",
    description:
      "A price could not be confirmed in time. Nothing was sent. Start a new deposit.",
  },
  QUOTE_UNDER_REVIEW: underReview("This deposit stopped while it was priced."),
  QUOTE_RETRYING: {
    title: "Preparing your deposit",
    description:
      "Getting a price is taking longer; it is retried automatically.",
  },
  FUNDING_PAUSED: {
    title: "Deposits paused",
    description:
      "Deposits are paused. Do not send now; a deposit already sent is still tracked.",
  },
  FUNDING_EXPIRED: {
    title: "Deposit window closed",
    description:
      "The deposit window closed before a deposit was seen. Do not send to that address.",
  },
  DEPOSIT_INCOMPLETE: {
    title: "Incomplete deposit",
    description:
      "Less than the exact amount arrived. It is refunded to your refund address at the deadline. Do not top up.",
  },
  PROVIDER_UNAVAILABLE: {
    title: "1Click unavailable",
    description:
      "1Click is temporarily unavailable. Processing continues when it recovers.",
  },
  PROVIDER_FAILED: underReview("1Click reported that the swap failed."),
  PROVIDER_REPORT_REJECTED: underReview(
    "1Click's report does not match the agreed quote."
  ),
  SWAP_UNDER_REVIEW: underReview("The swap needs a manual check."),
  REFUND_REPORTED: {
    title: "Refund reported",
    description:
      "1Click reported a refund to your {chain} refund address. This is the provider's report; check your wallet to confirm it arrived.",
  },
  CHAIN_CHECK_RETRYING: {
    title: "Checking the network",
    description: "A network check is being retried automatically.",
  },
  DELIVERY_UNDER_REVIEW: underReview(
    "The swap delivery could not be matched to this deposit."
  ),
  CUSTODY_UNDER_REVIEW: underReview("The swap delivery needs a manual check."),
  FORWARDING_DELAYED: {
    title: "Taking longer than usual",
    description:
      "This is taking longer than usual. Your funds are safe at the bridge forwarder; nothing to do.",
  },
  FORWARDING_UNDER_REVIEW: underReview(
    "The transfer into the bridge did not complete."
  ),
  MINT_DELAYED: {
    title: "Taking longer than usual",
    description:
      "This is taking longer than usual. The bridge has your deposit and is minting on Mavryk; nothing to do.",
  },
  MINT_UNDER_REVIEW: underReview("The mint on Mavryk needs a manual check."),
};

/** For a code this app does not know: read `userAction` instead. */
const userActionCopy: Record<IntentIssue["userAction"], Copy> = {
  WAIT: {
    title: "In progress",
    description: "Processing continues automatically; nothing to do.",
  },
  NEW_TRANSFER: {
    title: "Start a new deposit",
    description:
      "This deposit cannot continue and nothing was received through it. Start a new deposit.",
  },
  CHECK_REFUND: {
    title: "Check your refund",
    description: "Check your refund address on {chain}.",
  },
  CONTACT_SUPPORT: {
    title: "Deposit under review",
    description:
      "Your deposit needs a manual check. Do not send another deposit.",
  },
  UNKNOWN: {
    title: "Check the transfer status",
    description: "Check the transfer status.",
  },
};

const tones: Record<IntentIssue["userAction"], IntentIssueTone> = {
  WAIT: "info",
  NEW_TRANSFER: "warning",
  CHECK_REFUND: "warning",
  CONTACT_SUPPORT: "error",
  UNKNOWN: "info",
};

/**
 * Copy of a backend `issue`, keyed on its code with a fallback on its
 * `userAction`. An unknown value never blocks: it falls back to neutral copy
 * with the operation ID.
 */
export function getIntentIssueCopy(issue: IntentIssue): IntentIssueCopy {
  const copy =
    issue.code === "UNKNOWN"
      ? userActionCopy[issue.userAction]
      : issueCopy[issue.code];
  return {
    ...copy,
    tone: tones[issue.userAction],
    shouldShowOperationId:
      issue.code === "UNKNOWN" || issue.userAction === "CONTACT_SUPPORT",
  };
}

/** An operator has to look: never offer a second payment. */
export const isIntentIssueReview = (issue: IntentIssue | null | undefined) =>
  issue?.userAction === "CONTACT_SUPPORT";
