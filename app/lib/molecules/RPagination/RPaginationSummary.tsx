import clsx from "clsx";

import { RText } from "~/lib/atoms/RTypography/RText";

import styles from "./RPaginationSummary.module.css";

type RPaginationSummaryProps = {
  className?: string;
  /** One-based page shown */
  currentPage: number;
  /** Rows on this page */
  pageItemCount: number;
  pageSize: number;
  /** All rows across the pages */
  totalItems: number;
  /** Plural noun after the count, e.g. "assets", "orders" */
  noun: string;
};

/**
 * "Showing 1–8 of 15 orders" beside the pages (Figma mobile tables). Shown on
 * phones only: the desktop designs have just the pages.
 */
export function RPaginationSummary({
  className,
  currentPage,
  pageItemCount,
  pageSize,
  totalItems,
  noun,
}: RPaginationSummaryProps) {
  if (!pageItemCount) return null;

  const from = (currentPage - 1) * pageSize + 1;
  const to = from + pageItemCount - 1;

  return (
    <RText
      className={clsx(styles.summary, className)}
      color="neutral-500"
      size="body-s"
    >
      Showing{" "}
      <RText size="body-s" weight="medium">
        {from}–{to}
      </RText>{" "}
      of {totalItems} {noun}
    </RText>
  );
}
