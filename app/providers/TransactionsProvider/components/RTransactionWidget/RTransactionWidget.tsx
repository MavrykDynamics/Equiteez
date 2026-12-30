import type { ComponentProps, ReactNode } from "react";
import clsx from "clsx";

import Money from "~/lib/atoms/Money";
import { RButton } from "~/lib/atoms/RButton/RButton";

import { RIcon, type RIconName } from "~/lib/atoms/RIcon";
import { RText } from "~/lib/atoms/RTypography/RText";

import styles from "./RTransactionWidget.module.css";

/** The three deposit steps of the design, for both deposit routes. */
export const transactionWidgetStepLabels = [
  "Deposit Sent",
  "Coming To Your Equiteez Wallet",
  "Deposit Confirmed",
] as const;

export type RTransactionWidgetState =
  | {
      status: "progress";
      step: 1 | 2 | 3;
      /** Replaces the current step's label. */
      title?: string;
      /** Not shown on the card (Figma "widget" 9050:52035). */
      description?: string;
    }
  | { status: "success"; description?: string }
  | {
      status: "error" | "warning" | "waiting";
      title?: string;
      description: string;
    };

export type RTransactionWidgetProps = {
  /** Raw value; null means unavailable. Fiat formatting remains the default. */
  amount: ComponentProps<typeof Money>["children"] | null;
  amountMode?: "fiat" | "token";
  /** Prefixes the amount with "≈". */
  isAmountEstimate?: boolean;
  symbol?: string;
  /** Token logo shown after the amount. */
  tokenIcon?: ReactNode;
  state: RTransactionWidgetState;
  sourceExplorerUrl?: string;
  className?: string;
  /** Step labels; defaults to the three deposit steps. */
  steps?: readonly string[];
  /** Line under the steps; defaults to the current step's label. */
  stageLabel?: string;
  /** Accessible name of the card. */
  label?: string;
  /** Supplied only when WSS confirms a terminal transaction. */
  onDismiss?: () => void;
};

const messageIcons: Record<
  "success" | "error" | "warning" | "waiting",
  RIconName
> = {
  success: "check-24",
  error: "close",
  warning: "info",
  waiting: "info",
};

/**
 * Presentation only: callers supply the state and raw amount. Figma
 * "widget" 9817:694 (in progress) and the "Deposit Received" toast.
 */
export function RTransactionWidget({
  amount,
  symbol = "USD",
  amountMode = "fiat",
  isAmountEstimate = false,
  tokenIcon,
  state,
  className,
  steps = transactionWidgetStepLabels,
  stageLabel,
  label = "Bridge transaction",
  onDismiss,
}: RTransactionWidgetProps) {
  const isSuccess = state.status === "success";
  const isToken = amountMode === "token";
  const amountText =
    amount === null ? null : (
      <>
        {isAmountEstimate && "≈ "}
        {isToken ? (
          amount.toString()
        ) : (
          <Money fiat tooltip={false}>
            {amount}
          </Money>
        )}{" "}
        {symbol}
      </>
    );

  const dismissButton = onDismiss && (
    <RButton
      aria-label="Dismiss transaction"
      className={styles.dismiss}
      size="small"
      tone="black"
      variant="secondary"
      onClick={onDismiss}
    >
      <RIcon name="close" size="small" aria-hidden />
    </RButton>
  );

  return (
    <section
      aria-label={label}
      className={clsx(styles.widget, className)}
      data-status={state.status}
    >
      {!isSuccess && (
        <div className={styles.header}>
          <RText className={styles.title} size="body-sm" weight="medium">
            {amountText ? <>Depositing {amountText}</> : "Deposit in progress"}
          </RText>
          {amountText && tokenIcon && (
            <span className={styles.tokenIcon}>{tokenIcon}</span>
          )}
          {dismissButton}
        </div>
      )}
      <div role="status" aria-live="polite" aria-atomic="true">
        {state.status === "progress" ? (
          <>
            <ol className={styles.steps} aria-label="Bridge progress">
              {steps.map((defaultLabel, index) => {
                const step = index + 1;
                const isCurrent = step === state.step;
                const label = isCurrent
                  ? (state.title ?? defaultLabel)
                  : defaultLabel;
                const status = isCurrent
                  ? "loading"
                  : step < state.step
                    ? "success"
                    : "pending";
                return (
                  <li
                    key={defaultLabel}
                    className={styles.step}
                    data-current={isCurrent || undefined}
                    aria-current={isCurrent ? "step" : undefined}
                    aria-label={`${label}: ${isCurrent ? "in progress" : step < state.step ? "complete" : "pending"}`}
                    title={label}
                  >
                    <span
                      className={styles.indicator}
                      data-status={status}
                      aria-hidden="true"
                    >
                      {status === "pending" ? (
                        step
                      ) : (
                        <RIcon
                          className={styles.statusIcon}
                          name={isCurrent ? "loading-progress" : "check"}
                          strokeWidth={1.2}
                        />
                      )}
                    </span>
                  </li>
                );
              })}
            </ol>
            <RText className={styles.stage} size="body-s">
              {stageLabel ?? state.title ?? steps[state.step - 1]}
            </RText>
          </>
        ) : (
          <div className={styles.message}>
            <span className={styles.indicator} data-status={state.status}>
              <RIcon
                className={styles.statusIcon}
                name={messageIcons[state.status]}
                strokeWidth={1.2}
              />
            </span>
            {state.status === "success" ? (
              <div className={styles.messageCopy}>
                <RText size="body-m" weight="medium">
                  Deposit Received
                </RText>
                <RText color="neutral-700" size="body-sm">
                  {amountText && isToken ? (
                    <>{amountText} is in your Equiteez wallet.</>
                  ) : (
                    (state.description ??
                    "Your funds are in your Equiteez wallet.")
                  )}
                </RText>
              </div>
            ) : (
              <div className={styles.messageCopy}>
                <RText size="body-s" weight="medium">
                  {state.title ??
                    (state.status === "error"
                      ? "Transfer failed"
                      : "Confirmation pending")}
                </RText>
                <RText color="neutral-700" size="body-s">
                  {state.description}
                </RText>
              </div>
            )}
            {isSuccess && dismissButton}
          </div>
        )}
      </div>
    </section>
  );
}
