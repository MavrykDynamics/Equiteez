import { useId, useState, type ReactNode } from "react";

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
  onExplore: () => void;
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
  isFinished: boolean;
  /**
   * Transaction details of each step (`DetailRow`s), shown in its dropdown;
   * null when the step has none yet.
   */
  stepDetails: readonly (ReactNode | null)[];
  /** Extra action above the main one, e.g. checking a confirmation again. */
  action?: ReactNode;
  /** The X: closes the modal; the widget keeps following the deposit. */
  onClose: () => void;
  /** "Minimize & Explore" / "Start Investing": close and explore assets. */
  onExplore: () => void;
  onStartNew: () => void;
};

function DepositStep({
  step,
  index,
  details,
}: {
  step: DepositStatusStep;
  index: number;
  details: ReactNode | null;
}) {
  // Open while the step runs, closed once complete; the user may toggle it.
  // A status change resets the choice.
  const [toggled, setToggled] = useState<{
    status: DepositStatusStep["status"];
    isOpen: boolean;
  } | null>(null);
  const detailsId = useId();
  const hasDetails = Boolean(details) && step.status !== "pending";
  const isOpen =
    hasDetails &&
    (toggled?.status === step.status
      ? toggled.isOpen
      : step.status === "loading");
  const status = statusLabels[step.status];

  return (
    <li
      aria-current={step.status === "loading" ? "step" : undefined}
      className={styles.step}
      data-status={step.status}
    >
      <div className={styles.stepRow}>
        <StepIndicator index={index} status={step.status} />
        <span className={styles.stepCopy}>
          <span className={styles.stepTitle}>{step.title}</span>
          {(step.status === "loading" || step.status === "error") && (
            <span className={styles.stepDescription}>{step.description}</span>
          )}
        </span>
        {hasDetails ? (
          <button
            aria-controls={detailsId}
            aria-expanded={isOpen}
            aria-label={`${step.title}: ${status ?? "Pending"}. ${isOpen ? "Hide" : "Show"} transaction details`}
            className={styles.stepToggle}
            onClick={() => setToggled({ status: step.status, isOpen: !isOpen })}
            type="button"
          >
            {status && (
              <span className={styles.stepStatus} data-status={step.status}>
                {status}
              </span>
            )}
            <RIcon
              name={isOpen ? "arrow-short-up" : "arrow-short-down"}
              size="small"
            />
          </button>
        ) : (
          status && (
            <span className={styles.stepStatus} data-status={step.status}>
              {status}
            </span>
          )
        )}
      </div>
      {isOpen && (
        <dl
          aria-label={`${step.title} details`}
          className={styles.stepDetails}
          id={detailsId}
        >
          {details}
        </dl>
      )}
    </li>
  );
}

/**
 * Progress of one deposit (1Click operation or direct bridge); shares its
 * model with the widget card so minimize/reopen show the same steps. Each
 * step's dropdown holds its transactions.
 */
export function DepositStatusView({
  model,
  amount,
  isFinished,
  stepDetails,
  action,
  onClose,
  onExplore,
  onStartNew,
}: DepositStatusViewProps) {
  const steps = model ? getDepositSteps(model, "Pending") : [];
  const state = model?.state;
  const isSuccess = state?.status === "success";
  const alert =
    state && (state.status === "warning" || state.status === "error")
      ? state
      : null;
  const title = isSuccess
    ? "Transaction Completed!"
    : alert
      ? "Deposit Needs Attention"
      : "Processing Your Transaction…";

  return (
    <div className={styles.screen}>
      <DepositModalHeader onClose={onClose} title={title} />
      {amount && (
        <p className={styles.subtitle}>
          Deposit {amount.isEstimate ? "≈ " : ""}
          {amount.text} {amount.symbol}
          <RTokenIcon
            label={amount.symbol}
            size="small"
            src={getIntentTokenIcon(amount.symbol)}
          />
        </p>
      )}

      <ol aria-live="polite" className={styles.steps}>
        {steps.map((step, index) => (
          <DepositStep
            details={stepDetails[index] ?? null}
            index={index}
            key={`${index}-${steps.length}`}
            step={step}
          />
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
      {!isFinished && (
        <p className={styles.info}>
          <RIcon aria-hidden="true" name="info" size="small" />
          <span>
            You can close this window. The bridge keeps running and the funds
            will appear in your portfolio once process completes.
          </span>
        </p>
      )}

      <div className={styles.actions}>
        {action}
        {isSuccess ? (
          <RButton
            className={styles.action}
            onClick={onExplore}
            size="large"
            tone="black"
          >
            Start Investing
          </RButton>
        ) : isFinished ? (
          <RButton
            className={styles.action}
            onClick={onClose}
            size="large"
            tone="black"
            variant="secondary"
          >
            Close
          </RButton>
        ) : (
          <RButton
            className={styles.action}
            onClick={onExplore}
            size="large"
            tone="black"
            variant="secondary"
          >
            Minimize &amp; Explore
          </RButton>
        )}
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
  onExplore,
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
  const forwarding = backend?.forwarding;
  const hasSendingDetails = Boolean(
    backend?.delivery.transactionHashes.length ||
      forwarding?.transactionHash ||
      forwarding?.bridgeEvents.length
  );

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
      isFinished={!model || model.isTerminal}
      model={model}
      onClose={onClose}
      onExplore={onExplore}
      onStartNew={onStartNew}
      stepDetails={[
        <>
          <DetailRow label="You sent">
            {`${formatRawAmount(record.request.amountIn, source.decimals)} ${source.symbol} on ${source.networkName}`}
          </DetailRow>
          {fundingHash && (
            <Identity
              hash={fundingHash}
              href={fundingUrl}
              label={`${source.networkName} funding`}
            />
          )}
          {record.operationId && (
            <Identity hash={record.operationId} label="Operation ID" />
          )}
        </>,
        hasSendingDetails ? (
          <>
            {backend?.delivery.transactionHashes.map((hash) => (
              <Identity hash={hash} key={hash} label="1Click delivery" />
            ))}
            {forwarding?.transactionHash && (
              <Identity
                hash={forwarding.transactionHash}
                label="Sponsored forward"
              />
            )}
            {forwarding?.bridgeEvents.map((event) => (
              <Identity
                hash={`${event.transactionHash}:${event.logIndex}`}
                key={`${event.transactionHash}:${event.logIndex}`}
                label="Bridge wrap event"
              />
            ))}
          </>
        ) : null,
        backend?.settlement.mints.length ? (
          <>
            {backend.settlement.mints.map((mint) => (
              <Identity
                hash={mint.operationHash}
                key={mint.operationHash}
                label="Mavryk mint"
              />
            ))}
          </>
        ) : null,
      ]}
    />
  );
}
