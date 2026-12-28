import { useId, useState, type ReactNode } from "react";

import type { IntentsOperationView } from "~/hooks/useIntentsDeposit";
import { formatRawAmount, fromRawAmount } from "~/lib/intents/intentCatalog";
import type { IntentRecord } from "~/lib/intents/intentOperation";
import { secondsUntil } from "~/lib/intents/intentQuote";
import { RAlert } from "~/templates/Alert/RAlert";

import {
  formatArrivalEstimate,
  formatEstimatedAmount,
  formatRawDepositAmount,
} from "./depositFormat";
import { CopyableAddress, DetailRow, feeExplanation } from "./DepositParts";
import { DepositReview, NetworkRow, RateMessage } from "./DepositReview";
import { IntentsAddressView } from "./IntentsAddressView";
import styles from "./IntentsQuoteView.module.css";
import {
  getSlippageLabel,
  IntentsSlippagePanel,
  IntentsSlippageToggle,
} from "./IntentsSlippageControl";
import type { QuoteReview } from "./useReviewRepricing";

type IntentsQuoteViewProps = {
  review: QuoteReview;
  /** Persisted record of this request, once confirmed. */
  record: IntentRecord | undefined;
  operationView: IntentsOperationView | null;
  now: number;
  error: string | null;
  /** The rate was refreshed and the amounts changed since the last look. */
  isRateChanged?: boolean;
  /** Price protection now chosen; the review may still show the old one. */
  slippageBps?: number;
  /** Changes the price protection; read-only without it. */
  onSlippageChange?: (bps: number) => void;
  /** A new review is being prepared for a changed price protection. */
  isRepricing?: boolean;
  onConfirm: () => Promise<void> | void;
  onBack: () => void;
  onClose: () => void;
  /** Reviewed in the external form: any wallet or exchange pays. */
  isExternal?: boolean;
  /** Connector name of the EVM wallet, e.g. "MetaMask". */
  walletName?: string;
  /** Send actions; shown once the deposit address is published. */
  fundingSlot?: ReactNode;
  /**
   * The reviewed wallet sends the deposit: Confirm goes straight to the
   * wallet prompt, and the deposit address screen is skipped.
   */
  isWalletSend?: boolean;
  /** The wallet is being asked to send. */
  isFunding?: boolean;
  /** Last wallet send failure, e.g. a rejected request. */
  fundingError?: string | null;
  /** Asks the wallet again after a rejection. */
  onFund?: () => Promise<void> | void;
  /** Opens the deposit address to pay from another wallet or exchange. */
  onShowAddress?: () => void;
};

const minimumHint =
  "The least that arrives, whatever the market does. If the rate drops below this, the deposit is cancelled or refunded.";
const priceProtectionHint =
  "How far the rate may move before the deposit is cancelled or refunded.";

/**
 * Review of a 1Click request. With a connected wallet, Confirm creates the
 * operation and the wallet is asked to send it right away. Otherwise, or
 * after "Pay from another wallet", the deposit address follows (backend.md
 * §8, §9) so the user can pay from any wallet or exchange. Every phase
 * renders here: local review → creating → preparing the quote → deposit
 * instructions, with paused/mismatch notices.
 */
export function IntentsQuoteView({
  review,
  record,
  operationView,
  now,
  error,
  isRateChanged = false,
  slippageBps = review.request.slippageBps,
  onSlippageChange,
  isRepricing = false,
  onConfirm,
  onBack,
  onClose,
  isExternal = false,
  walletName,
  fundingSlot,
  isWalletSend = false,
  isFunding = false,
  fundingError = null,
  onFund,
  onShowAddress,
}: IntentsQuoteViewProps) {
  const [isSlippageOpen, setIsSlippageOpen] = useState(false);
  const slippagePanelId = useId();
  const { option, settlement, request, preview } = review;
  const { asset, network } = option;
  const destination = settlement.destination;
  const isOperation = review.phase === "operation";
  const readyInstructions =
    operationView?.status === "ready"
      ? record?.backend?.fundingInstructions
      : null;

  const warning: { header: string; text: string } | null = !isOperation
    ? null
    : operationView?.status === "paused"
      ? {
          header: "Nothing was sent",
          text: "Deposits are temporarily unavailable. Do not send anything. Go back and try again later.",
        }
      : operationView?.status === "mismatch"
        ? {
            header: "Nothing was sent",
            text: `The deposit service returned instructions that do not match your request (${operationView.detail}). Do not send anything.`,
          }
        : operationView?.status === "review"
          ? { header: operationView.title, text: operationView.detail }
          : null;
  // A waiting issue beside the normal flow, e.g. 1Click is unavailable.
  const operationNote =
    isOperation &&
    (operationView?.status === "preparing" || operationView?.status === "ready")
      ? (operationView.note ?? null)
      : null;
  const alerts = (operationNote || warning || error) && (
    <>
      {operationNote && (
        <RAlert role="status" type="info" variant="message">
          {operationNote}
        </RAlert>
      )}
      {warning && (
        <RAlert header={warning.header} role="alert" variant="message">
          {warning.text}
        </RAlert>
      )}
      {error && (
        <RAlert role="alert" type="error" variant="message">
          {error}
        </RAlert>
      )}
    </>
  );

  // A wallet send never shows the deposit address screen.
  if (readyInstructions && !isWalletSend)
    return (
      <IntentsAddressView
        alerts={alerts}
        fundingSlot={fundingSlot}
        instructions={readyInstructions}
        now={now}
        onBack={onBack}
        onClose={onClose}
        operationId={record?.operationId}
        review={review}
      />
    );

  const estimated = (raw: string) =>
    `${formatEstimatedAmount(fromRawAmount(raw, destination.decimals))} ${destination.symbol}`;
  // The wallet that sends: reviewed with the request, kept by the record.
  const wallet = review.sourceWallet;
  const sender =
    typeof wallet === "string" ? wallet : (wallet?.address ?? null);
  const senderName =
    typeof wallet === "string"
      ? (record?.sourceWalletName ?? walletName ?? "your wallet")
      : (wallet?.walletName ?? "your wallet");
  const timeEstimate = formatArrivalEstimate(
    preview.providerTimeEstimateSeconds
  );
  const hasRefundFee = Boolean(preview.refundFee && preview.refundFee !== "0");
  // Refunds go back to the sending wallet; only another address is shown.
  const isRefundElsewhere =
    !sender || sender.toLowerCase() !== request.refundAddress.toLowerCase();

  const canAskWalletAgain =
    isWalletSend &&
    isOperation &&
    !isFunding &&
    operationView?.status === "ready";
  const isRejected = record?.fundingState === "rejected";
  const sendFailure =
    isWalletSend && isOperation && !isFunding
      ? isRejected
        ? `You rejected the request in ${senderName}. Nothing was sent.`
        : record?.fundingState === "not_started" && fundingError
          ? fundingError
          : null
      : null;
  const canRetry = canAskWalletAgain && Boolean(sendFailure);
  const isPreparing =
    review.phase === "creating" || (isOperation && !canRetry && !warning);
  const busyLabel = isRepricing
    ? "Refreshing The Rate…"
    : !isPreparing
      ? null
      : isFunding
        ? "Confirm In Your Wallet…"
        : isWalletSend
          ? "Preparing Your Deposit…"
          : "Preparing Your Deposit Address…";
  // The rate is held by the preview, then by the published instructions.
  const heldUntil = isOperation
    ? readyInstructions?.fundingExpiresAt
    : preview.expiresAt;

  return (
    <DepositReview
      action={{
        label: canRetry
          ? "Try Again"
          : isWalletSend
            ? "Confirm Deposit"
            : "Get Deposit Address",
        onClick: canRetry ? onFund : onConfirm,
        disabled: isOperation && !canRetry,
      }}
      alerts={
        (alerts || sendFailure) && (
          <>
            {alerts}
            {sendFailure && (
              <RAlert role="alert" type="error" variant="message">
                {sendFailure}
              </RAlert>
            )}
          </>
        )
      }
      busyLabel={busyLabel}
      destinationSymbol={destination.symbol}
      details={
        <>
          <NetworkRow network={network} />
          <DetailRow hint={priceProtectionHint} label="Price protection">
            {onSlippageChange && review.phase === "review" ? (
              <IntentsSlippageToggle
                isOpen={isSlippageOpen}
                onToggle={() => setIsSlippageOpen((isOpen) => !isOpen)}
                panelId={slippagePanelId}
                slippageBps={slippageBps}
              />
            ) : (
              getSlippageLabel(request.slippageBps)
            )}
          </DetailRow>
          {onSlippageChange && review.phase === "review" && isSlippageOpen && (
            <div className={styles.slippage}>
              <IntentsSlippagePanel
                id={slippagePanelId}
                onChange={onSlippageChange}
                slippageBps={slippageBps}
              />
            </div>
          )}
          {timeEstimate && (
            <DetailRow label="Estimated time">{timeEstimate}</DetailRow>
          )}
          <DetailRow hint={feeExplanation} label="Fee">
            {preview.withdrawFee && preview.withdrawFee !== "0"
              ? `${formatRawAmount(preview.withdrawFee, settlement.decimals)} ${settlement.symbol}`
              : "Included"}
          </DetailRow>
          {isRefundElsewhere && (
            <DetailRow label="Refunds go to">
              <CopyableAddress
                address={request.refundAddress}
                label="refund address"
              />
            </DetailRow>
          )}
          {hasRefundFee && preview.refundFee && (
            <DetailRow label="Refund fee (only if refunded)">
              {`${formatRawAmount(preview.refundFee, asset.decimals)} ${asset.symbol}`}
            </DetailRow>
          )}
        </>
      }
      footer={
        canRetry && onShowAddress ? (
          <button
            className={styles.textAction}
            onClick={onShowAddress}
            type="button"
          >
            Pay from another wallet
          </button>
        ) : undefined
      }
      isLocked={isPreparing}
      minimum={estimated(preview.destinationMinAmountOut)}
      minimumHint={minimumHint}
      notice={
        isRateChanged && !busyLabel
          ? "The rate refreshed. Check the new amount, then confirm."
          : undefined
      }
      onBack={onBack}
      onClose={onClose}
      option={option}
      rateMessage={
        warning ? undefined : (
          <RateMessage
            isRefreshing={isRepricing}
            secondsLeft={heldUntil ? secondsUntil(heldUntil, now) : null}
          />
        )
      }
      received={`≈ ${estimated(preview.destinationAmountOut)}`}
      recipient={request.recipient}
      sender={isExternal ? null : sender}
      sent={`${formatRawDepositAmount(request.amountIn, asset.decimals)} ${asset.symbol}`}
    />
  );
}
