import type { HTMLAttributes, ReactNode } from "react";
import clsx from "clsx";

import { RIcon, type RIconName } from "~/lib/atoms/RIcon";

import styles from "./RAlert.module.css";

export type RAlertType = "info" | "warning" | "error";

export type RAlertProps = Omit<HTMLAttributes<HTMLElement>, "title"> & {
  type?: RAlertType;
  /** Omit for a single-paragraph message */
  header?: ReactNode;
  /** Right of the header, e.g. a countdown */
  trailing?: ReactNode;
  /**
   * "message" is the Figma "message" component (9815:727) of the deposit
   * popups: 16px icon by type, medium header, light pink for errors
   */
  variant?: "alert" | "message";
  children: ReactNode;
};

const MESSAGE_ICONS: Record<RAlertType, RIconName> = {
  info: "info",
  warning: "info",
  error: "warning",
};

export function RAlert({
  type = "warning",
  header,
  trailing,
  variant = "alert",
  children,
  className,
  ...props
}: RAlertProps) {
  const isMessage = variant === "message";
  return (
    <section
      {...props}
      className={clsx(
        styles.alert,
        styles[type],
        isMessage && styles.message,
        className
      )}
    >
      <RIcon
        className={styles.icon}
        name={isMessage ? MESSAGE_ICONS[type] : "info"}
        size={isMessage ? "small" : "medium"}
      />
      <div className={styles.content}>
        {(header || trailing) && (
          <span className={styles.headerRow}>
            <span className={styles.header}>{header}</span>
            {trailing}
          </span>
        )}
        <span
          className={styles.description}
          data-standalone={!header || undefined}
        >
          {children}
        </span>
      </div>
    </section>
  );
}
