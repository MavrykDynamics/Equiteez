import { useId, useState, type ReactNode } from "react";

import { RButton } from "~/lib/atoms/RButton";
import { RIcon } from "~/lib/atoms/RIcon";
import { RPopupHeader } from "~/lib/molecules/RPopupHeader";
import { getIntentNetworkIcon } from "~/lib/intents/intentAssetIcon";
import type { IntentSourceOption } from "~/lib/intents/intentCatalog";
import { formatCountdown } from "~/lib/intents/intentQuote";
import { RAlert } from "~/templates/Alert/RAlert";

import {
  BusyButton,
  DetailRow,
  MaskedAddress,
  MavrykTokenNetworkIcon,
  NetworkValue,
  SourceTokenIcon,
  ValueWithIcon,
} from "./DepositParts";
import styles from "./DepositReview.module.css";

/** The countdown turns red for the last seconds. */
const TIMER_WARNING_SECONDS = 10;

/** "Rate held for you", with the real time left; none while it is unknown. */
export function RateMessage({
  secondsLeft,
  isRefreshing = false,
}: {
  secondsLeft: number | null;
  /** A new price is on its way: nothing on screen is held. */
  isRefreshing?: boolean;
}) {
  if (isRefreshing)
    return (
      <RAlert header="Refreshing the rate" variant="message">
        The amounts above update in a moment. Check them, then confirm.
      </RAlert>
    );
  const isExpired = secondsLeft === 0;
  return (
    <RAlert
      header={isExpired ? "Rate expired" : "Rate held for you"}
      trailing={
        secondsLeft === null ? undefined : (
          <span
            aria-label={`Time left: ${formatCountdown(secondsLeft)}`}
            className={styles.timer}
            data-ending={secondsLeft <= TIMER_WARNING_SECONDS || undefined}
            role="timer"
          >
            {formatCountdown(secondsLeft)}
          </span>
        )
      }
      variant="message"
    >
      {isExpired
        ? "Confirm to refresh it. If the amount changes, you'll check it first."
        : secondsLeft === null
          ? "We're preparing your deposit. You get at least the amount shown above."
          : secondsLeft <= TIMER_WARNING_SECONDS
            ? "Almost out of time. We'll refresh the rate and keep your amount."
            : "Confirm before the timer ends. If it runs out, we refresh the rate for you."}
    </RAlert>
  );
}

/** Network row of the details. */
export function NetworkRow({
  network,
}: {
  network: IntentSourceOption["network"];
}) {
  return (
    <DetailRow label="Network">
      <NetworkValue
        icon={getIntentNetworkIcon(network.key)}
        name={network.name}
      />
    </DetailRow>
  );
}

/** Rows behind "Show Details". */
export function CollapsibleDetails({
  children,
  isHidden = false,
}: {
  children: ReactNode;
  /** Shows nothing, and keeps the choice for when it is back. */
  isHidden?: boolean;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const detailsId = useId();
  if (isHidden) return null;
  return (
    <>
      <button
        aria-controls={detailsId}
        aria-expanded={isOpen}
        className={styles.toggle}
        onClick={() => setIsOpen((current) => !current)}
        type="button"
      >
        {isOpen ? "Hide Details" : "Show Details"}
        <RIcon name="arrow-short-down" size="small" />
      </button>
      {isOpen && (
        <dl aria-label="Details" className={styles.list} id={detailsId}>
          {children}
        </dl>
      )}
    </>
  );
}

type DepositReviewProps = {
  option: IntentSourceOption;
  /** "5,000.00 USDC". */
  sent: string;
  /** "≈ 4,999.95 wUSDT". */
  received: string;
  destinationSymbol: string;
  /** Sending wallet; null when any wallet or exchange pays. */
  sender: string | null;
  recipient: string;
  minimum: string;
  minimumHint: string;
  /** Rows behind "Show Details". */
  details: ReactNode;
  /** Right under the summary, e.g. "The rate refreshed." */
  notice?: ReactNode;
  /** Errors and warnings, above the rate message. */
  alerts?: ReactNode;
  /** "Rate held for you"; none for a fixed 1:1 rate. */
  rateMessage?: ReactNode;
  /** What is happening; replaces the action with a busy button. */
  busyLabel?: string | null;
  /** A request is running: no way back and no details. */
  isLocked?: boolean;
  action: {
    label: string;
    onClick?: () => Promise<void> | void;
    disabled?: boolean;
  };
  onBack: () => void;
  onClose: () => void;
};

/**
 * Review Deposit, shared by the 1Click and the direct bridge routes: the two
 * amounts, who sends and receives, the least that arrives, collapsible
 * details and one action.
 */
export function DepositReview({
  option,
  sent,
  received,
  destinationSymbol,
  sender,
  recipient,
  minimum,
  minimumHint,
  details,
  notice,
  alerts,
  rateMessage,
  busyLabel,
  isLocked = false,
  action,
  onBack,
  onClose,
}: DepositReviewProps) {
  const amounts = [
    {
      label: "You deposit",
      value: sent,
      icon: <SourceTokenIcon option={option} size="large" />,
    },
    {
      label: "You get",
      value: received,
      icon: <MavrykTokenNetworkIcon size="large" symbol={destinationSymbol} />,
    },
  ];

  return (
    <div className={styles.screen}>
      <RPopupHeader
        onBack={isLocked ? undefined : onBack}
        onClose={onClose}
        title="Review Deposit"
      />
      <div className={styles.top}>
        <div className={styles.summary}>
          {amounts.map(({ label, value, icon }, index) => (
            <div className={styles.amount} key={label}>
              {index > 0 && (
                <RIcon
                  aria-hidden="true"
                  className={styles.arrow}
                  name="arrow-long-right"
                  size="small"
                />
              )}
              {icon}
              <span className={styles.amountCopy}>
                <span className={styles.amountLabel}>{label}</span>
                <span className={styles.amountValue}>{value}</span>
              </span>
            </div>
          ))}
        </div>
        {notice && (
          <RAlert role="status" type="info" variant="message">
            {notice}
          </RAlert>
        )}
      </div>

      <div className={styles.rows}>
        <dl aria-label="Deposit request" className={styles.list}>
          <DetailRow label="From">
            {sender ? (
              <MaskedAddress address={sender} />
            ) : (
              "Any wallet or exchange"
            )}
          </DetailRow>
          <DetailRow label="To">
            <MaskedAddress address={recipient} />
          </DetailRow>
          <DetailRow hint={minimumHint} label="You get at least">
            <ValueWithIcon
              icon={
                <MavrykTokenNetworkIcon
                  size="small"
                  symbol={destinationSymbol}
                />
              }
            >
              {minimum}
            </ValueWithIcon>
          </DetailRow>
        </dl>
        <CollapsibleDetails isHidden={isLocked}>{details}</CollapsibleDetails>
      </div>

      {alerts}
      <div className={styles.bottom}>
        {rateMessage}
        {busyLabel ? (
          <BusyButton className={styles.action}>
            <span role="status">{busyLabel}</span>
          </BusyButton>
        ) : (
          <RButton
            className={styles.action}
            disabled={action.disabled}
            onClick={action.onClick}
            size="medium"
            tone="black"
          >
            {action.label}
          </RButton>
        )}
      </div>
    </div>
  );
}
