import { useMemo } from "react";
import type { BigNumber } from "bignumber.js";

import type { IntentsDepositController } from "~/hooks/useIntentsDeposit";
import { groupIntentNetworks } from "~/lib/intents/intentGroups";
import {
  hasFundedResult,
  isHoldingsScanEmpty,
  type IntentHoldings,
} from "~/lib/intents/intentHoldings";
import type { IntentSourceOption } from "~/lib/intents/intentCatalog";
import type { EthereumContext } from "~/providers/EthereumProvider/ethereum.provider.types";

import { IntentsDetailsStep } from "./IntentsDetailsStep";
import type { IntentsPickerKind } from "./IntentsPickerView";
import styles from "./IntentsView.module.css";
import { IntentsWalletsStep } from "./IntentsWalletsStep";

export type IntentsFormStep = "wallets" | "details";

type IntentsViewProps = {
  deposit: IntentsDepositController;
  ethereumWallet: EthereumContext;
  /** Connector name of the external wallet, e.g. "MetaMask". */
  walletName: string | undefined;
  /** Connector logo of the external wallet, when it has one. */
  walletIcon?: string;
  /** Mavryk balance of the token received; omitted while unknown. */
  receiveBalance?: BigNumber;
  isMavrykBusy: boolean;
  onConnectMavryk: () => Promise<void> | void;
  onReview: () => Promise<void> | void;
  reviewError?: string | null;
  step: IntentsFormStep;
  onStepChange: (step: IntentsFormStep) => void;
  onOpenPicker: (kind: IntentsPickerKind) => void;
};

const stepLabels: Record<IntentsFormStep, string> = {
  wallets: "Step 1. Connect",
  details: "Step 2. Deposit",
};

/** What the connected EVM wallet holds, for the wallets step; null while unknown. */
function getEvmHoldingsHint(
  options: readonly IntentSourceOption[],
  holdings: IntentHoldings,
  isBridgeOnly: boolean
) {
  const evm = options.filter((option) => option.network.family === "evm");
  const names = groupIntentNetworks(evm)
    .filter((group) => hasFundedResult(holdings, group.options))
    .map((group) => group.network.name);
  if (names.length) return `Found balances on ${names.join(", ")}.`;
  if (!isHoldingsScanEmpty(holdings, evm)) return null;
  // The direct bridge is sent from the connected wallet only.
  return isBridgeOnly
    ? "No supported assets found in this wallet."
    : "No supported assets found in this wallet. You can still pay from any wallet or exchange.";
}

/** "Any Network": Step 1. Connect, then Step 2. Deposit. */
export function IntentsView({
  deposit,
  ethereumWallet,
  walletName,
  walletIcon,
  receiveBalance,
  isMavrykBusy,
  onConnectMavryk,
  onReview,
  reviewError,
  step,
  onStepChange,
  onOpenPicker,
}: IntentsViewProps) {
  const holdingsHint = useMemo(
    () =>
      getEvmHoldingsHint(
        deposit.catalog.options,
        deposit.holdings,
        deposit.isBridgeOnly
      ),
    [deposit.catalog.options, deposit.holdings, deposit.isBridgeOnly]
  );
  return (
    <div
      aria-label="Deposit from any network"
      className={styles.view}
      // The method tabs are shown on the first step only.
      role={step === "wallets" ? "tabpanel" : "region"}
    >
      <ol aria-label="Deposit steps" className={styles.steps}>
        {(["wallets", "details"] as const).map((item) => (
          <li
            aria-current={item === step ? "step" : undefined}
            className={styles.stepItem}
            data-active={item === step || step === "details" || undefined}
            data-current={item === step || undefined}
            key={item}
          >
            {stepLabels[item]}
          </li>
        ))}
      </ol>

      {step === "wallets" ? (
        <IntentsWalletsStep
          ethereumWallet={ethereumWallet}
          holdingsHint={holdingsHint}
          isBridgeOnly={deposit.isBridgeOnly}
          isMavrykBusy={isMavrykBusy}
          onConnectMavryk={onConnectMavryk}
          onContinue={() => onStepChange("details")}
          recipient={deposit.recipient}
          walletIcon={walletIcon}
          walletName={walletName}
        />
      ) : (
        <IntentsDetailsStep
          deposit={deposit}
          ethereumWallet={ethereumWallet}
          isMavrykBusy={isMavrykBusy}
          onConnectWallets={() => onStepChange("wallets")}
          onOpenPicker={onOpenPicker}
          onReview={onReview}
          receiveBalance={receiveBalance}
          reviewError={reviewError}
          walletIcon={walletIcon}
        />
      )}
    </div>
  );
}
