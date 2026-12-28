import type { ReactNode } from "react";

import {
  IntentsDetailsStep,
  type IntentsDetailsStepProps,
} from "./IntentsDetailsStep";
import styles from "./IntentsView.module.css";
import { IntentsWalletsStep } from "./IntentsWalletsStep";

/**
 * Screens of "Any Network" before the review: Step 1 (how to send), "Connect
 * A Wallet" (`IntentsConnectView`, rendered by the modal), Step 2 with a
 * connected wallet, and "Send From External Wallet".
 */
export type IntentsFormStep = "wallets" | "connect" | "details" | "external";

type IntentsViewProps = Omit<IntentsDetailsStepProps, "mode"> & {
  step: Exclude<IntentsFormStep, "connect">;
};

/** Two-bar indicator; the external flow has no steps in the design. */
function DepositSteps({ step }: { step: "wallets" | "details" }) {
  const labels = {
    wallets: "Step 1. Connect",
    details: "Step 2. Deposit",
  } as const;
  return (
    <ol aria-label="Deposit steps" className={styles.steps}>
      {(["wallets", "details"] as const).map((item) => (
        <li
          aria-current={item === step ? "step" : undefined}
          className={styles.stepItem}
          data-active={item === step || step === "details" || undefined}
          data-current={item === step || undefined}
          key={item}
        >
          {labels[item]}
        </li>
      ))}
    </ol>
  );
}

/** "Any Network": Step 1. Connect, then Step 2. Deposit or an external send. */
export function IntentsView({ step, ...props }: IntentsViewProps) {
  const { deposit, ethereumWallet, isMavrykBusy } = props;
  let content: ReactNode;
  if (step === "wallets")
    content = (
      <>
        <DepositSteps step={step} />
        <IntentsWalletsStep
          isBridgeOnly={deposit.isBridgeOnly}
          isMavrykBusy={isMavrykBusy}
          isWalletBusy={
            ethereumWallet.isConnecting || ethereumWallet.isReconnecting
          }
          onConnectMavryk={props.onConnectMavryk}
          onConnectWallet={props.onConnectWallet}
          onSendExternal={() => props.onSendExternal()}
          recipient={deposit.recipient}
        />
      </>
    );
  else
    content = (
      <>
        {step === "details" && <DepositSteps step={step} />}
        <IntentsDetailsStep
          {...props}
          key={step}
          mode={step === "external" ? "external" : "wallet"}
        />
      </>
    );
  return (
    <div
      aria-label={
        step === "external"
          ? "Send from an external wallet"
          : "Deposit from any network"
      }
      className={styles.view}
      // The method tabs are shown on the first step only.
      role={step === "wallets" ? "tabpanel" : "region"}
    >
      {content}
    </div>
  );
}
