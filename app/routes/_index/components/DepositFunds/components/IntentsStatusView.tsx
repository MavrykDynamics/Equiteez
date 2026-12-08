import type { ReactNode } from "react";

import { RButton } from "~/lib/atoms/RButton";
import { RIcon } from "~/lib/atoms/RIcon";
import { RTokenIcon } from "~/lib/atoms/RTokenIcon";
import { HashChip } from "~/lib/molecules/HashChip";
import { getIntentTokenIcon } from "~/lib/intents/intentAssetIcon";
import type { IntentRecord } from "~/lib/intents/intentOperation";
import { formatRawAmount } from "~/lib/intents/intentCatalog";
import { getIntentFundingUrl } from "~/providers/TransactionsProvider/intentWidget";
import { RAlert } from "~/templates/Alert/RAlert";
import type { TransactionWidgetModel } from "~/providers/TransactionsProvider/transactionWidget.helpers";

import { getDepositSteps, type DepositStatusStep } from "./depositSteps";
import { DepositModalHeader, DetailRow } from "./DepositParts";
import styles from "./IntentsStatusView.module.css";

type IntentsStatusViewProps = {
  record: IntentRecord;
  /** Same model the global widget renders for this operation. */
  model: TransactionWidgetModel | null;
  onClose: () => void;
  onStartNew: () => void;
};

export function Identity({
  label,
  hash,
  href,
}: {
  label: string;
  hash: string;
  href?: string;
}) {
  return (
    <DetailRow label={label}>
      {href ? (
        <a
          className={styles.link}
          href={href}
          rel="noopener noreferrer"
          target="_blank"
        >
          {hash.slice(0, 10)}…{hash.slice(-6)}
        </a>
      ) : (
        <HashChip
          aria-label={`Copy ${label}`}
          firstCharsCount={10}
          hash={hash}
          lastCharsCount={6}
          type="link"
        />
      )}
    </DetailRow>
  );
}

const statusLabels: Partial<Record<DepositStatusStep["status"], string>> = {
  success: "Complete",
  loading: "In progress",
  error: "Failed",
};

function StepIndicator({
  status,
  index,
}: {
  status: DepositStatusStep["status"];
  index: number;
}) {
  return (
    <span aria-hidden="true" className={styles.indicator} data-status={status}>
      {status === "success" ? (
        <RIcon name="check" size="small" />
      ) : status === "loading" ? (
        <RIcon className={styles.spinner} name="loading" size="small" />
      ) : status === "error" ? (
        <RIcon name="cross" size="small" />
      ) : (
        index + 1
      )}
    </span>
  );
}

type DepositStatusViewProps = {
  /** Same model the global widget renders for this deposit. */
  model: TransactionWidgetModel | null;
  /** Amount received (or expected) on Mavryk; null when unknown. */
  amount: {
    text: string;
    symbol: string;
    isEstimate: boolean;
  } | null;
  isReceived: boolean;
  isFinished: boolean;
  /** Rows of the "Transaction details" list. */
  details: ReactNode;
  /** Extra action above Close, e.g. checking a confirmation again. */
  action?: ReactNode;
  onClose: () => void;
  onStartNew: () => void;
};

/**
 * Progress of one deposit (1Click operation or direct bridge); shares its
 * model with the widget card so minimize/reopen show the same steps.
 */
export function DepositStatusView({
  model,
  amount,
  isReceived,
  isFinished,
  details,
  action,
  onClose,
  onStartNew,
}: DepositStatusViewProps) {
  const steps = model ? getDepositSteps(model, "Pending") : [];
  const state = model?.state;
  const title = amount ? (
    <span className={styles.title}>
      {amount.isEstimate ? "≈ " : ""}
      {amount.text} {amount.symbol}
      <RTokenIcon
        label={amount.symbol}
        size="medium"
        src={getIntentTokenIcon(amount.symbol)}
      />
    </span>
  ) : (
    "Deposit Funds"
  );
  const alert =
    state && (state.status === "warning" || state.status === "error")
      ? state
      : null;
  const notice =
    state?.status === "success"
      ? (state.description ?? "Arrived in your Mavryk account.")
      : null;

  return (
    <div className={styles.screen}>
      <DepositModalHeader onClose={onClose} title={title} />
      <p className={styles.subtitle}>
        {isReceived
          ? "Received in your Mavryk Wallet"
          : "Depositing funds to your Mavryk Wallet"}
      </p>

      <ol aria-live="polite" className={styles.steps}>
        {steps.map((step, index) => (
          <li
            aria-current={step.status === "loading" ? "step" : undefined}
            className={styles.step}
            data-status={step.status}
            key={`${index}-${steps.length}`}
          >
            <StepIndicator index={index} status={step.status} />
            <span className={styles.stepCopy}>
              <span className={styles.stepTitle}>{step.title}</span>
              {(step.status === "loading" || step.status === "error") && (
                <span className={styles.stepDescription}>
                  {step.description}
                </span>
              )}
            </span>
            {statusLabels[step.status] && (
              <span className={styles.stepStatus} data-status={step.status}>
                {statusLabels[step.status]}
              </span>
            )}
          </li>
        ))}
      </ol>

      {alert && (
        <RAlert
          header={alert.title ?? "Check your deposit"}
          role="alert"
          type={alert.status === "error" ? "error" : "warning"}
        >
          {alert.description}
        </RAlert>
      )}
      {notice && (
        <p className={styles.notice} role="status">
          {notice}
        </p>
      )}
      {!isFinished && (
        <p className={styles.info}>
          <RIcon aria-hidden="true" name="info" size="small" />
          <span>
            You can close this window. The bridge keeps running and the funds
            will appear in your portfolio once process completes.
          </span>
        </p>
      )}

      <details className={styles.details}>
        <summary className={styles.detailsSummary}>
          Transaction details
          <RIcon name="arrow-short-down" size="small" />
        </summary>
        <dl aria-label="Deposit identifiers" className={styles.detailsList}>
          {details}
        </dl>
      </details>

      <div className={styles.actions}>
        {action}
        <RButton
          className={styles.action}
          onClick={onClose}
          size="large"
          tone="black"
          variant="secondary"
        >
          {isFinished ? "Close" : "Minimize And Continue Browsing"}
        </RButton>
        {!isFinished && (
          <button
            className={styles.textAction}
            onClick={onStartNew}
            type="button"
          >
            Start a new deposit
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * Progress of one 1Click operation. The identifiers stay separate: the
 * funding hash, the 1Click delivery transfers, the sponsored forward and its
 * ERC20WrapAsked events, and the Mavryk mint are different transactions.
 */
export function IntentsStatusView({
  record,
  model,
  onClose,
  onStartNew,
}: IntentsStatusViewProps) {
  const backend = record.backend;
  const fundingHash = record.sourceHashes.at(-1);
  const fundingUrl = getIntentFundingUrl(record);
  const { destination, source } = record;
  const confirmedAmount = backend?.settlement.confirmedAmount;
  const isReceived = Boolean(confirmedAmount && confirmedAmount !== "0");
  const shownAmount = isReceived
    ? confirmedAmount
    : record.expectedDestinationAmount;

  return (
    <DepositStatusView
      amount={
        shownAmount
          ? {
              text: formatRawAmount(shownAmount, destination.decimals),
              symbol: destination.symbol,
              isEstimate: !isReceived,
            }
          : null
      }
      details={
        <>
          <DetailRow label="You sent">
            {`${formatRawAmount(record.request.amountIn, source.decimals)} ${source.symbol} on ${source.networkName}`}
          </DetailRow>
          {record.operationId && (
            <Identity hash={record.operationId} label="Operation ID" />
          )}
          {fundingHash && (
            <Identity
              hash={fundingHash}
              href={fundingUrl}
              label={`${source.networkName} funding`}
            />
          )}
          {backend?.delivery.transactionHashes.map((hash) => (
            <Identity hash={hash} key={hash} label="1Click delivery" />
          ))}
          {backend?.forwarding.transactionHash && (
            <Identity
              hash={backend.forwarding.transactionHash}
              label="Sponsored forward"
            />
          )}
          {backend?.forwarding.bridgeEvents.map((event) => (
            <Identity
              hash={`${event.transactionHash}:${event.logIndex}`}
              key={`${event.transactionHash}:${event.logIndex}`}
              label="Bridge wrap event"
            />
          ))}
          {backend?.settlement.mints.map((mint) => (
            <Identity
              hash={mint.operationHash}
              key={mint.operationHash}
              label="Mavryk mint"
            />
          ))}
        </>
      }
      isFinished={!model || model.isTerminal}
      isReceived={isReceived}
      model={model}
      onClose={onClose}
      onStartNew={onStartNew}
    />
  );
}
