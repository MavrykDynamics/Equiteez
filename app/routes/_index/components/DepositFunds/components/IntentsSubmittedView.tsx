import type { BigNumber } from "bignumber.js";

import { RButton } from "~/lib/atoms/RButton";
import { RPopupHeader } from "~/lib/molecules/RPopupHeader";

import { DepositPicks } from "./DepositPicks";
import styles from "./IntentsSubmittedView.module.css";

type IntentsSubmittedViewProps = {
  /** What is expected on Mavryk, for "Your deposit buys"; null if unknown. */
  amount: BigNumber | null;
  /** Closes the modal; the widget card keeps following the deposit. */
  onMinimize: () => void;
  /** "Explore All Assets": close and explore assets. */
  onExplore: () => void;
  /** "Invest Now": close and open the asset's trade page. */
  onInvest: (assetAddress: string) => void;
  onViewDetails: () => void;
};

/** Shown once, right after the deposit was sent from this modal. */
export function IntentsSubmittedView({
  amount,
  onMinimize,
  onExplore,
  onInvest,
  onViewDetails,
}: IntentsSubmittedViewProps) {
  return (
    <div className={styles.screen}>
      <RPopupHeader
        description={
          <span role="status">
            Your funds are on the way to your Equiteez wallet. You&apos;ll be
            notified once they&apos;re available.
          </span>
        }
        icon="check-24"
        iconTone="green"
        onClose={onMinimize}
        title="Deposit Submitted"
      />
      <DepositPicks amount={amount} onInvest={onInvest} />
      <hr className={styles.divider} />
      <div className={styles.actions}>
        <RButton
          className={styles.action}
          onClick={onViewDetails}
          size="medium"
          tone="black"
          variant="secondary"
        >
          View Details
        </RButton>
        <RButton
          className={styles.action}
          onClick={onExplore}
          size="medium"
          tone="black"
        >
          Explore All Assets
        </RButton>
      </div>
    </div>
  );
}
