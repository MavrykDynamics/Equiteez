import { RButton } from "~/lib/atoms/RButton";
import { RIcon } from "~/lib/atoms/RIcon";
import { RHeading } from "~/lib/atoms/RTypography/RHeading";

import styles from "./IntentsSubmittedView.module.css";

type IntentsSubmittedViewProps = {
  /** Closes the modal; the widget card keeps following the deposit. */
  onMinimize: () => void;
  /** "Explore Assets": close and explore assets. */
  onExplore: () => void;
  onViewDetails: () => void;
};

/** Shown once, right after the deposit was sent from this modal. */
export function IntentsSubmittedView({
  onMinimize,
  onExplore,
  onViewDetails,
}: IntentsSubmittedViewProps) {
  return (
    <div className={styles.screen}>
      <button
        aria-label="Close deposit funds"
        className={styles.close}
        onClick={onMinimize}
        type="button"
      >
        <RIcon name="close" size="medium" />
      </button>
      <span aria-hidden="true" className={styles.badge}>
        <RIcon name="check" size="medium" />
      </span>
      <div className={styles.copy} role="status">
        <RHeading as="h2" size="h6">
          Deposit Submitted
        </RHeading>
        <p className={styles.text}>
          Your transaction has been submitted.
          <br />
          Your funds are being transferred to your wallet. You&apos;ll be
          notified once they&apos;re available.
        </p>
      </div>
      <hr className={styles.divider} />
      <div className={styles.actions}>
        <RButton
          className={styles.action}
          onClick={onViewDetails}
          size="large"
          tone="black"
          variant="secondary"
        >
          View Details
        </RButton>
        <RButton
          className={styles.action}
          onClick={onExplore}
          size="large"
          tone="black"
        >
          Explore Assets
        </RButton>
      </div>
    </div>
  );
}
