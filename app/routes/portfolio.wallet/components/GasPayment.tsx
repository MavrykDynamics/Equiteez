/**
 * "Gas Payment" card: how the wallet pays for orders, Gas Credits or MVRK.
 * A choice is saved at once. Hidden where the backend offers only one way.
 */
import { useState } from "react";
import clsx from "clsx";

import { RButton } from "~/lib/atoms/RButton";
import { RSkeleton } from "~/lib/atoms/RSkeleton";
import { RHeading } from "~/lib/atoms/RTypography/RHeading";
import { RText } from "~/lib/atoms/RTypography/RText";
import { useGasPayment } from "~/providers/GasPaymentProvider/GasPaymentProvider";
import type { PaymentMode } from "~/providers/WalletProvider/capabilities";

import pageStyles from "../styles.module.css";
import styles from "./GasPayment.module.css";

const METHODS: { id: PaymentMode; label: string; description: string }[] = [
  {
    id: "gasless",
    label: "Gas Credits",
    description: "Buy, sell, cancel and claim refunds without MVRK.",
  },
  {
    id: "mvrk",
    label: "MVRK",
    description: "Pay the network fee of every action in MVRK.",
  },
];

export function GasPayment() {
  const {
    method,
    isGaslessOffered,
    canChoose,
    isLoading,
    isSaving,
    hasLoadError,
    error,
    save,
    reload,
  } = useGasPayment();

  // Nothing to choose here, or not known yet that there will be
  if (!isGaslessOffered || !(canChoose || isLoading || hasLoadError)) {
    return null;
  }

  return (
    <section className={pageStyles.section}>
      <div className={pageStyles.sectionIntro}>
        <RHeading
          as="h2"
          className={pageStyles.sectionTitle}
          size="h6"
          weight="medium"
        >
          Gas Payment
        </RHeading>
        <RText color="neutral-700" size="body-s">
          Withdrawals and primary purchases always use MVRK.
        </RText>
      </div>

      {method ? (
        <GasPaymentSwitch isSaving={isSaving} method={method} onSelect={save} />
      ) : isLoading ? (
        <RSkeleton
          className={styles.skeleton}
          radius="none"
          variant="surface"
        />
      ) : null}

      {error ? (
        <div className={styles.error}>
          <p className={pageStyles.error} role="alert">
            {error}
          </p>
          {hasLoadError ? (
            <RButton
              onClick={reload}
              size="small"
              tone="black"
              variant="secondary"
            >
              Try Again
            </RButton>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

export function GasPaymentSwitch({
  method,
  isSaving,
  onSelect,
}: {
  method: PaymentMode;
  isSaving: boolean;
  onSelect: (method: PaymentMode) => Promise<unknown>;
}) {
  // Shown as chosen while it is being saved; back to the saved one if it fails
  const [pending, setPending] = useState<PaymentMode | null>(null);
  const selected = pending ?? method;

  const handleSelect = async (next: PaymentMode) => {
    setPending(next);
    try {
      await onSelect(next);
    } finally {
      setPending(null);
    }
  };

  return (
    <div className={styles.switchWrapper}>
      <div
        aria-busy={isSaving}
        aria-label="Gas payment method"
        className={styles.switch}
        role="radiogroup"
      >
        {METHODS.map(({ id, label }) => (
          <label
            className={clsx(
              styles.option,
              id === selected && styles.optionSelected
            )}
            key={id}
          >
            <input
              checked={id === selected}
              className={styles.input}
              disabled={isSaving}
              name="gas-payment-method"
              onChange={() => void handleSelect(id)}
              type="radio"
              value={id}
            />
            <RText
              color={id === selected ? "neutral-white" : "neutral-black"}
              size="body-sm"
            >
              {label}
            </RText>
          </label>
        ))}
      </div>
      <RText aria-live="polite" color="neutral-700" size="body-sm">
        {METHODS.find(({ id }) => id === selected)?.description}
      </RText>
    </div>
  );
}
