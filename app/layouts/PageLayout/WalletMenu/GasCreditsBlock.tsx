/**
 * Gas Credits in the wallet widget: the balance and Add Credits. Only while
 * the wallet pays with Gas Credits.
 */
import { RButton } from "~/lib/atoms/RButton";
import { RText } from "~/lib/atoms/RTypography/RText";
import { getCreditsLabel } from "~/lib/credits/credits.utils";
import { useCredits } from "~/lib/credits/useCredits";
import { useGasPayment } from "~/providers/GasPaymentProvider/GasPaymentProvider";

import styles from "./GasCreditsBlock.module.css";

export function GasCreditsBlock({
  onAddCredits,
}: {
  onAddCredits: () => void;
}) {
  const isGasless = useGasPayment().method === "gasless";
  const credits = useCredits(isGasless);

  if (!isGasless) return null;

  return (
    <section aria-label="Gas Credits" className={styles.block}>
      <div className={styles.balance}>
        <RText color="neutral-700" size="body-s">
          Gas Credits
        </RText>
        <RText aria-live="polite" size="body-sm" weight="medium">
          {getCreditsLabel(credits)}
        </RText>
      </div>
      <RButton
        onClick={onAddCredits}
        size="small"
        tone="black"
        variant="secondary"
      >
        Add Credits
      </RButton>
    </section>
  );
}
