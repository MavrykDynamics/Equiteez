import { useId, type ReactNode } from "react";
import { BigNumber } from "bignumber.js";
import clsx from "clsx";

import { RIcon } from "~/lib/atoms/RIcon";
import { AssetField } from "~/lib/organisms/AssetField";

import styles from "./RAmountInput.module.css";

export type RAmountInputProps = {
  label: ReactNode;
  amount: BigNumber | undefined;
  /** Maximum fractional digits accepted by the input. */
  decimals: number;
  onChange: (value?: BigNumber) => void;
  /** Selected token; `null` shows the placeholder pill. */
  token: { symbol: string; icon: ReactNode; subtitle?: ReactNode } | null;
  /** Two-line pill shown without a token; defaults to "Select". */
  tokenPlaceholder?: { title: string; subtitle?: string };
  /** Opens the token picker; without it the pill is display-only. */
  onTokenClick?: () => void;
  /** The token picker is open: turns the chevron and outlines the pill. */
  isTokenMenuOpen?: boolean;
  /** Top-right content, e.g. the wallet balance and a Max action. */
  balance?: ReactNode;
  /** Optional bottom row. */
  footer?: ReactNode;
  /** Dims the whole card and disables every control. */
  disabled?: boolean;
  /** Disables typing only (e.g. a fixed amount). */
  isAmountDisabled?: boolean;
  /**
   * Read-only amount text in place of the input, e.g. "≈ 4,999.95"; `null`
   * shows the greyed placeholder.
   */
  amountText?: ReactNode;
  placeholder?: string;
  className?: string;
};

/** "5,000.00"; every decimal stays. */
const formatIdleAmount = (amount: BigNumber) =>
  amount.toFormat(Math.max(2, amount.decimalPlaces() ?? 0));

/** Redesign token amount input: label, balance, token pill and amount. */
export function RAmountInput({
  label,
  amount,
  decimals,
  onChange,
  token,
  tokenPlaceholder = { title: "Select" },
  onTokenClick,
  isTokenMenuOpen = false,
  balance,
  footer,
  disabled = false,
  isAmountDisabled = false,
  amountText,
  placeholder = "0.00",
  className,
}: RAmountInputProps) {
  const labelId = useId();
  const subtitle = token ? token.subtitle : tokenPlaceholder.subtitle;
  const pill = (
    <>
      {token ? token.icon : <span className={styles.emptyIcon} />}
      <span className={styles.pillCopy}>
        <span className={styles.pillLabel}>
          {token?.symbol ?? tokenPlaceholder.title}
        </span>
        {subtitle && <span className={styles.pillSubtitle}>{subtitle}</span>}
      </span>
      {onTokenClick && (
        <RIcon
          className={styles.pillChevron}
          data-open={isTokenMenuOpen || undefined}
          name="arrow-short-down"
          size="small"
        />
      )}
    </>
  );

  return (
    <div
      aria-disabled={disabled || undefined}
      className={clsx(styles.card, disabled && styles.disabled, className)}
      data-footer={Boolean(footer) || undefined}
      role="group"
      aria-labelledby={labelId}
    >
      <div className={styles.header}>
        <span className={styles.label} id={labelId}>
          {label}
        </span>
        {balance && <span className={styles.balance}>{balance}</span>}
      </div>
      <div className={styles.body}>
        {onTokenClick ? (
          <button
            aria-expanded={isTokenMenuOpen}
            aria-haspopup="listbox"
            aria-label={
              token ? `Change token, ${token.symbol}` : "Select token"
            }
            className={clsx(styles.pill, styles.pillButton)}
            data-open={isTokenMenuOpen || undefined}
            disabled={disabled}
            onClick={onTokenClick}
            type="button"
          >
            {pill}
          </button>
        ) : (
          <span className={styles.pill}>{pill}</span>
        )}
        {amountText !== undefined ? (
          <span
            className={styles.amountText}
            data-empty={amountText === null || undefined}
          >
            {amountText ?? placeholder}
          </span>
        ) : (
          <div
            className={styles.field}
            data-filled={Boolean(amount) || undefined}
          >
            <AssetField
              aria-labelledby={labelId}
              assetDecimals={decimals}
              className={styles.input}
              containerClassName={styles.inputContainer}
              disabled={disabled || isAmountDisabled}
              inputMode="decimal"
              max={9999999999999}
              min={0}
              onChange={(value) =>
                onChange(value ? new BigNumber(value) : undefined)
              }
              placeholder={placeholder}
              style={{
                padding: "1px 2px 0 0",
                borderRadius: 0,
                height: "auto",
              }}
              value={amount?.toFixed()}
            />
            {/* Drawn over the input while it is not edited. The input keeps the
                plain number: changing its text on focus would drop the
                selection, and typing would add to the old amount. */}
            {amount && (
              <span aria-hidden="true" className={styles.idleAmount}>
                {formatIdleAmount(amount)}
              </span>
            )}
          </div>
        )}
      </div>
      {footer && <div className={styles.footer}>{footer}</div>}
    </div>
  );
}
