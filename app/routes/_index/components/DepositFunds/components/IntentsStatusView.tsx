import { useId, useState, type ReactNode } from "react";

import { RButton } from "~/lib/atoms/RButton";
import { RIcon } from "~/lib/atoms/RIcon";
import { HashChip } from "~/lib/molecules/HashChip";
import { RPopupHeader } from "~/lib/molecules/RPopupHeader";
import type { IntentRecord } from "~/lib/intents/intentOperation";
import { fromRawAmount } from "~/lib/intents/intentCatalog";
import { getIntentFundingUrl } from "~/providers/TransactionsProvider/intentWidget";
import { RAlert } from "~/templates/Alert/RAlert";
import type { TransactionWidgetModel } from "~/providers/TransactionsProvider/transactionWidget.helpers";

import {
  formatDepositAmount,
  formatEstimatedAmount,
  formatRawDepositAmount,
} from "./depositFormat";
import {
  getDepositSteps,
  getIntentStageLabel,
  type DepositStatusStep,
} from "./depositSteps";
import {
  DetailRow,
  MaskedAddress,
  MavrykTokenNetworkIcon,
  ValueWithIcon,
} from "./DepositParts";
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
  loading: "In Progress",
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
        <RIcon name="loading-progress" size="small" />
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
  /** What was sent and where, e.g. "5,000.00 USDC on Base". */
  source: string;
  /** Short name of the running stage, when it is a usual one. */
  stageLabel?: string | null;
  /** Paid from another wallet or an exchange. */
  isExternal?: boolean;
  isFinished: boolean;
  /**
   * Details of each step (`DetailRow`s), shown in its dropdown; null when
   * the step has none yet.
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
          <span className={styles.stepDescription}>{step.description}</span>
        </span>
        {hasDetails ? (
          <button
            aria-controls={detailsId}
            aria-expanded={isOpen}
            aria-label={`${step.title}: ${status ?? "Pending"}. ${isOpen ? "Hide" : "Show"} details`}
            className={styles.stepToggle}
            onClick={() => setToggled({ status: step.status, isOpen: !isOpen })}
            type="button"
          >
            {status && (
              <span className={styles.stepStatus} data-status={step.status}>
                {status}
              </span>
            )}
            <RIcon name="arrow-short-down" size="small" />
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

/** "4,999.95 wUSDT" with the token's logo, "≈" while it is an estimate. */
export function ReceivedAmount({
  amount,
}: {
  amount: NonNullable<DepositStatusViewProps["amount"]>;
}) {
  return (
    <ValueWithIcon
      icon={<MavrykTokenNetworkIcon size="small" symbol={amount.symbol} />}
    >
      {`${amount.isEstimate ? "≈ " : ""}${amount.text} ${amount.symbol}`}
    </ValueWithIcon>
  );
}

/**
 * Progress of one deposit (1Click operation or direct bridge); shares its
 * model with the widget card so minimize/reopen show the same steps. Each
 * step's dropdown holds its details and transactions.
 */
export function DepositStatusView({
  model,
  amount,
  source,
  stageLabel,
  isExternal,
  isFinished,
  stepDetails,
  action,
  onClose,
  onExplore,
  onStartNew,
}: DepositStatusViewProps) {
  const steps = model
    ? getDepositSteps(model, { source, stageLabel, isExternal })
    : [];
  const state = model?.state;
  const isSuccess = state?.status === "success";
  const alert =
    state && (state.status === "warning" || state.status === "error")
      ? state
      : null;
  const amountText = amount && (
    <span className={styles.amount}>
      {isSuccess
        ? `${amount.text} ${amount.symbol} is in your Equiteez wallet`
        : `Depositing ${amount.isEstimate ? "≈ " : ""}${amount.text} ${amount.symbol}`}
      <MavrykTokenNetworkIcon size="small" symbol={amount.symbol} />
    </span>
  );

  return (
    <div className={styles.screen}>
      {isSuccess ? (
        <RPopupHeader
          description={amountText}
          icon="check"
          iconTone="green"
          onClose={onClose}
          title="Deposit Complete"
        />
      ) : alert ? (
        <RPopupHeader
          description={amountText}
          icon="info"
          iconTone="yellow"
          onClose={onClose}
          title="Deposit Needs Attention"
        />
      ) : (
        <RPopupHeader
          description={amountText}
          icon="loading-progress"
          iconTone="yellow"
          onClose={onClose}
          title="Processing Your Deposit"
        />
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
          variant="message"
        >
          {alert.description}
        </RAlert>
      )}
      {!isFinished && (
        <RAlert type="info" variant="message">
          You can close this window. Your deposit keeps going in the background
          and we&apos;ll let you know when it arrives.
        </RAlert>
      )}

      <div className={styles.actions}>
        {action}
        {isSuccess ? (
          <RButton
            className={styles.action}
            onClick={onExplore}
            size="medium"
            tone="black"
          >
            Start Investing
          </RButton>
        ) : isFinished ? (
          <RButton
            className={styles.action}
            onClick={onClose}
            size="medium"
            tone="black"
            variant="secondary"
          >
            Close
          </RButton>
        ) : (
          <RButton
            className={styles.action}
            onClick={onExplore}
            size="medium"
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

/** Rows of the last step: where the deposit lands, and what arrived. */
export function ArrivalDetails({
  recipient,
  amount,
}: {
  recipient: string;
  /** Null until the amount is confirmed on Mavryk. */
  amount: DepositStatusViewProps["amount"];
}) {
  return (
    <>
      <DetailRow label="To">
        <MaskedAddress address={recipient} />
      </DetailRow>
      <DetailRow label="Network">Mavryk</DetailRow>
      <DetailRow label="Received">
        {amount ? <ReceivedAmount amount={amount} /> : "Pending"}
      </DetailRow>
    </>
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
  const received = shownAmount
    ? fromRawAmount(shownAmount, destination.decimals)
    : null;
  const amount = received && {
    text: isReceived
      ? formatDepositAmount(received)
      : formatEstimatedAmount(received),
    symbol: destination.symbol,
    isEstimate: !isReceived,
  };
  const forwarding = backend?.forwarding;

  return (
    <DepositStatusView
      amount={amount}
      isExternal={record.fundingState === "external"}
      isFinished={!model || model.isTerminal}
      model={model}
      onClose={onClose}
      onExplore={onExplore}
      onStartNew={onStartNew}
      source={`${formatRawDepositAmount(record.request.amountIn, source.decimals)} ${source.symbol} on ${source.networkName}`}
      stageLabel={getIntentStageLabel(record)}
      stepDetails={[
        fundingHash || record.operationId || record.sourceWallet ? (
          <>
            {record.sourceWallet && (
              <DetailRow label="From">
                <MaskedAddress address={record.sourceWallet} />
              </DetailRow>
            )}
            {fundingHash && (
              <Identity
                hash={fundingHash}
                href={fundingUrl}
                label="Transaction"
              />
            )}
            {record.operationId && (
              <Identity hash={record.operationId} label="Operation ID" />
            )}
          </>
        ) : null,
        <>
          <DetailRow label="Route">NEAR Intents</DetailRow>
          {amount && (
            <DetailRow label={isReceived ? "Received" : "Expected"}>
              <ReceivedAmount amount={amount} />
            </DetailRow>
          )}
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
        </>,
        <>
          <ArrivalDetails
            amount={isReceived ? amount : null}
            recipient={record.request.recipient}
          />
          {backend?.settlement.mints.map((mint) => (
            <Identity
              hash={mint.operationHash}
              key={mint.operationHash}
              label="Mavryk mint"
            />
          ))}
        </>,
      ]}
    />
  );
}
