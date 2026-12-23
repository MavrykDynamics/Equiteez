import type { ReactNode } from "react";
import QRCode from "react-qr-code";

import { RButton } from "~/lib/atoms/RButton";
import { RIcon } from "~/lib/atoms/RIcon";
import { RTokenIcon } from "~/lib/atoms/RTokenIcon";
import { RTooltip } from "~/lib/atoms/RTooltip/RTooltip";
import type {
  IntentsOperationView,
  IntentsReview,
} from "~/hooks/useIntentsDeposit";
import {
  getIntentNetworkIcon,
  getIntentTokenIcon,
} from "~/lib/intents/intentAssetIcon";
import {
  formatBps,
  formatRawAmount,
  fromRawAmount,
} from "~/lib/intents/intentCatalog";
import type { IntentRecord } from "~/lib/intents/intentOperation";
import {
  formatCountdown,
  formatTimeEstimate,
  secondsUntil,
} from "~/lib/intents/intentQuote";
import { RAlert } from "~/templates/Alert/RAlert";

import {
  AccountAvatar,
  CopyableAddress,
  DepositModalHeader,
  DetailRow,
  DotsLoader,
  feeExplanation,
  ReviewCard,
  RouteCard,
  shortenHash,
  ValueWithIcon,
} from "./DepositParts";
import styles from "./IntentsQuoteView.module.css";

type QuoteReview = Extract<
  IntentsReview,
  { phase: "review" | "creating" | "operation" }
>;

type IntentsQuoteViewProps = {
  review: QuoteReview;
  /** Persisted record of this request, once confirmed. */
  record: IntentRecord | undefined;
  operationView: IntentsOperationView | null;
  now: number;
  error: string | null;
  notice?: string | null;
  onConfirm: () => Promise<void> | void;
  onBack: () => void;
  onClose: () => void;
  isBackDisabled?: boolean;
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

/**
 * Review of a 1Click request (collapsible card, as in the design). With a
 * connected wallet, Confirm creates the operation and the wallet is asked to
 * send it right away. Otherwise, or after "Pay from another wallet", the
 * deposit screen follows (backend.md §8, §9):
 * network, exact amount, deposit address with QR code, memo, countdown to
 * `fundingExpiresAt` and the refund address, so the user can pay from any
 * wallet or exchange. Every phase renders here: local review → creating →
 * preparing the quote → deposit instructions, with paused/mismatch notices.
 */
export function IntentsQuoteView({
  review,
  record,
  operationView,
  now,
  error,
  notice,
  onConfirm,
  onBack,
  onClose,
  isBackDisabled = false,
  walletName,
  fundingSlot,
  isWalletSend = false,
  isFunding = false,
  fundingError = null,
  onFund,
  onShowAddress,
}: IntentsQuoteViewProps) {
  const { option, settlement, request, preview } = review;
  const { asset, network } = option;
  const destination = settlement.destination;
  const sourceAmount = (raw: string) =>
    `${formatRawAmount(raw, asset.decimals)} ${asset.symbol}`;
  const settlementAmount = (raw: string) =>
    `${formatRawAmount(raw, settlement.decimals)} ${destination.symbol}`;
  const destinationAmount = (raw: string) =>
    `${formatRawAmount(raw, destination.decimals)} ${destination.symbol}`;
  const readyInstructions =
    operationView?.status === "ready"
      ? record?.backend?.fundingInstructions
      : null;
  // A wallet send never shows the deposit address screen.
  const instructions = isWalletSend ? null : readyInstructions;
  const isCreating = review.phase === "creating";
  const sourceIcon = (
    <RTokenIcon
      label={asset.symbol}
      size="small"
      src={getIntentTokenIcon(asset.symbol, asset.coingeckoId)}
    />
  );
  const destinationIcon = (size: "small" | "large") => (
    <RTokenIcon
      label={destination.symbol}
      size={size}
      src={getIntentTokenIcon(destination.symbol)}
    />
  );
  // The wallet that sends: reviewed with the request, kept by the record.
  const wallet = review.sourceWallet;
  const fromAddress =
    typeof wallet === "string" ? wallet : (wallet?.address ?? null);
  const fromName =
    typeof wallet === "string"
      ? (record?.sourceWalletName ?? walletName ?? "Wallet")
      : wallet?.walletName;
  const amountIn = instructions?.amount ?? request.amountIn;
  const expected = instructions
    ? settlementAmount(instructions.bridgeableAmountOut)
    : destinationAmount(preview.destinationAmountOut);
  const minimum = instructions
    ? settlementAmount(instructions.bridgeableMinAmountOut)
    : destinationAmount(preview.destinationMinAmountOut);
  const timeEstimate = formatTimeEstimate(preview.providerTimeEstimateSeconds);

  const isOperationPhase = review.phase === "operation";
  const warning: { header: string; text: string } | null = !isOperationPhase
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
    isOperationPhase &&
    (operationView?.status === "preparing" || operationView?.status === "ready")
      ? (operationView.note ?? null)
      : null;

  const feeValue = (
    <RTooltip content={feeExplanation}>
      <span
        aria-label={`Fee. ${feeExplanation}`}
        className={styles.fee}
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
        tabIndex={0}
      >
        {preview.withdrawFee && preview.withdrawFee !== "0"
          ? `${formatRawAmount(preview.withdrawFee, settlement.decimals)} ${settlement.symbol}`
          : "Included"}
        <RIcon name="info" size="small" />
      </span>
    </RTooltip>
  );
  const networkValue = (
    <ValueWithIcon
      icon={
        <RTokenIcon
          label={network.name}
          size="small"
          src={getIntentNetworkIcon(network.key)}
        />
      }
    >
      {network.name}
    </ValueWithIcon>
  );
  const fromValue = fromAddress
    ? `${shortenHash(fromAddress)} · ${fromName}`
    : "Any wallet or exchange";
  const hasRefundFee = Boolean(preview.refundFee && preview.refundFee !== "0");
  // Refunds go back to the sending wallet; only another address is shown.
  const isRefundElsewhere =
    !fromAddress ||
    fromAddress.toLowerCase() !== request.refundAddress.toLowerCase();

  const alerts = (
    <>
      {notice && (
        <RAlert header="Price updated" role="status">
          {notice}
        </RAlert>
      )}
      {operationNote && (
        <RAlert header="Please wait" role="status">
          {operationNote}
        </RAlert>
      )}
      {warning && (
        <RAlert header={warning.header} role="alert">
          {warning.text}
        </RAlert>
      )}
      {error && (
        <RAlert header="Something went wrong" role="alert" type="error">
          {error}
        </RAlert>
      )}
    </>
  );

  const header = (
    <>
      <DepositModalHeader
        isBackDisabled={isCreating || isBackDisabled}
        onBack={onBack}
        onClose={onClose}
        title={instructions ? "Send Your Deposit" : "Review Deposit"}
      />

      <RouteCard
        from={{
          icon: destinationIcon("large"),
          label: "Receiving",
          value: expected,
        }}
        to={{
          icon: <AccountAvatar />,
          label: "To",
          value: shortenHash(request.recipient),
        }}
      />
    </>
  );

  if (!instructions) {
    const isOperation = review.phase === "operation";
    const sendFailure =
      isWalletSend &&
      isOperation &&
      !isFunding &&
      (record?.fundingState === "rejected" ||
        (record?.fundingState === "not_started" && Boolean(fundingError)))
        ? (fundingError ?? record?.fundingError ?? null)
        : null;
    const canRetry = Boolean(
      isWalletSend &&
        isOperation &&
        !isFunding &&
        operationView?.status === "ready" &&
        (record?.fundingState === "rejected" ||
          record?.fundingState === "not_started") &&
        (sendFailure || record?.fundingState === "rejected")
    );
    const isBusy = isCreating || (isOperation && !canRetry && !warning);

    return (
      <div className={styles.screen}>
        {header}

        <ReviewCard
          details={
            <>
              <DetailRow label="From">{fromValue}</DetailRow>
              <DetailRow label="Network">{networkValue}</DetailRow>
              <DetailRow label="Fee">{feeValue}</DetailRow>
              <DetailRow label="Max slippage">
                {formatBps(request.slippageBps)}
              </DetailRow>
              {timeEstimate && (
                <DetailRow label="Estimated Time">{timeEstimate}</DetailRow>
              )}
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
                  {sourceAmount(preview.refundFee)}
                </DetailRow>
              )}
            </>
          }
          label="Deposit request"
          summary={
            <>
              <DetailRow label="You Send">
                <ValueWithIcon icon={sourceIcon}>
                  {sourceAmount(amountIn)}
                </ValueWithIcon>
              </DetailRow>
              <DetailRow label="Minimum Received">
                <ValueWithIcon icon={destinationIcon("small")}>
                  {minimum}
                </ValueWithIcon>
              </DetailRow>
            </>
          }
        />

        {alerts}
        {sendFailure && (
          <RAlert header="Transfer not sent" role="alert" type="error">
            {sendFailure}
          </RAlert>
        )}

        <div className={styles.actions}>
          {isBusy ? (
            <RButton
              aria-busy="true"
              className={styles.action}
              disabled
              iconLeft={<DotsLoader />}
              size="large"
              tone="black"
            >
              {isWalletSend
                ? "Confirm In Your Wallet"
                : "Preparing your deposit address…"}
            </RButton>
          ) : (
            <RButton
              className={styles.action}
              disabled={isOperation && !canRetry}
              onClick={canRetry ? onFund : onConfirm}
              size="large"
              tone="black"
            >
              Confirm Deposit
            </RButton>
          )}
          {canRetry && onShowAddress && (
            <button
              className={styles.textAction}
              onClick={onShowAddress}
              type="button"
            >
              Pay from another wallet
            </button>
          )}
          <p className={styles.caption} role={isBusy ? "status" : undefined}>
            {isBusy && isWalletSend ? (
              isFunding ? (
                `Approve the ${sourceAmount(amountIn)} transfer in your wallet.`
              ) : (
                "Preparing your deposit…"
              )
            ) : isWalletSend ? (
              <>
                Transfers are irreversible.
                <br />
                Tokens arrive in your Mavryk wallet automatically.
              </>
            ) : (
              <>
                Nothing is sent yet. Next you get the deposit address and send
                the exact amount; a price below your minimum is rejected.
                <br />
                Tokens arrive in your Mavryk wallet automatically.
              </>
            )}
          </p>
        </div>
      </div>
    );
  }

  // Deposit address screen: pay from any wallet or exchange.
  return (
    <div className={styles.screen}>
      {header}

      <div className={styles.qr}>
        <QRCode
          aria-label={`QR code for the ${network.name} deposit address`}
          role="img"
          size={146}
          value={instructions.depositAddress}
        />
      </div>
      <RAlert header={`Send exactly ${sourceAmount(instructions.amount)}`}>
        Send it on {network.name} before the timer runs out. An exchange that
        deducts a withdrawal fee delivers less, and 1Click then refunds instead
        of swapping.
        {instructions.depositMemo &&
          " Include the memo below, or the deposit cannot be credited."}
      </RAlert>

      <hr className={styles.divider} />

      <dl aria-label="Deposit route" className={styles.rows}>
        <DetailRow label="From">{fromValue}</DetailRow>
        <DetailRow label="Network">{networkValue}</DetailRow>
        <DetailRow label="Amount to send">
          <CopyableAddress
            address={fromRawAmount(
              instructions.amount,
              asset.decimals
            ).toFixed()}
            isFull
            label="exact amount"
          />
        </DetailRow>
        <DetailRow label="Deposit address">
          <CopyableAddress
            address={instructions.depositAddress}
            label="deposit address"
          />
        </DetailRow>
        {instructions.depositMemo && (
          <DetailRow label="Memo (required)">
            <CopyableAddress
              address={instructions.depositMemo}
              className={styles.memo}
              isFull
              label="memo"
            />
          </DetailRow>
        )}
        <DetailRow label="Send within">
          <span aria-live="off">
            {formatCountdown(secondsUntil(instructions.fundingExpiresAt, now))}
          </span>
        </DetailRow>
        <DetailRow label="To">
          {`${shortenHash(request.recipient)} · Mavryk`}
        </DetailRow>
        {timeEstimate && (
          <DetailRow label="Estimated Time">{timeEstimate}</DetailRow>
        )}
        <DetailRow label="Refunds go to">
          <CopyableAddress
            address={request.refundAddress}
            label="refund address"
          />
        </DetailRow>
      </dl>

      <hr className={styles.divider} />

      <dl aria-label="Executable quote" className={styles.rows}>
        <DetailRow label="You Send Exactly">
          <ValueWithIcon icon={sourceIcon}>
            {sourceAmount(amountIn)}
          </ValueWithIcon>
        </DetailRow>
        <DetailRow label="You Receive">
          <ValueWithIcon icon={destinationIcon("small")}>
            ≈ {expected}
          </ValueWithIcon>
        </DetailRow>
        <DetailRow label="Minimum received">
          <ValueWithIcon icon={destinationIcon("small")}>
            {minimum}
          </ValueWithIcon>
        </DetailRow>
        <DetailRow label="Fee">{feeValue}</DetailRow>
        {hasRefundFee && preview.refundFee && (
          <DetailRow label="Refund fee (only if refunded)">
            {sourceAmount(preview.refundFee)}
          </DetailRow>
        )}
        <DetailRow label="Max slippage">
          {formatBps(request.slippageBps)}
        </DetailRow>
        {record?.operationId && (
          <DetailRow label="Operation ID">
            <CopyableAddress
              address={record.operationId}
              label="operation ID"
            />
          </DetailRow>
        )}
      </dl>

      {alerts}

      <div className={styles.actions}>{fundingSlot}</div>
    </div>
  );
}
