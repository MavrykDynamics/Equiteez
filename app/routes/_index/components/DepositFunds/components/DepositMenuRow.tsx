import type { ReactNode } from "react";

import styles from "./DepositMenuRow.module.css";

type DepositMenuRowProps = {
  icon: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  /** Right column, e.g. the balance or "4 networks". */
  value?: ReactNode;
  note?: ReactNode;
  isSelected?: boolean;
  onClick: () => void;
};

/** Row of the token, coin and network dropdowns; the list has the listbox role. */
export function DepositMenuRow({
  icon,
  title,
  subtitle,
  value,
  note,
  isSelected = false,
  onClick,
}: DepositMenuRowProps) {
  return (
    <button
      aria-selected={isSelected}
      className={styles.row}
      data-selected={isSelected || undefined}
      onClick={onClick}
      role="option"
      type="button"
    >
      {icon}
      <span className={styles.copy}>
        <span className={styles.title}>{title}</span>
        {subtitle && <span className={styles.subtitle}>{subtitle}</span>}
      </span>
      {(value || note) && (
        <span className={styles.end}>
          {value && <span className={styles.title}>{value}</span>}
          {note && <span className={styles.subtitle}>{note}</span>}
        </span>
      )}
    </button>
  );
}
