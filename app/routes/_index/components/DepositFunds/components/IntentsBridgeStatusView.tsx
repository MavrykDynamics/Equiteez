import { RButton } from "~/lib/atoms/RButton";
import type { IntentsBridgeReview } from "~/hooks/useIntentsDeposit";
import { INTENT_BRIDGE_DESTINATION } from "~/lib/intents/intentBridge";
import type { UsdtBridgeState } from "~/providers/EthereumProvider/hooks/useUsdtBridge";
import type { TransactionWidgetModel } from "~/providers/TransactionsProvider/transactionWidget.helpers";

import { DetailRow } from "./DepositParts";
import { DepositStatusView, Identity } from "./IntentsStatusView";
import styles from "./IntentsStatusView.module.css";

type IntentsBridgeStatusViewProps = {
  review: IntentsBridgeReview;
  state: UsdtBridgeState | null;
  /** Same model the global widget renders for this deposit. */
  model: TransactionWidgetModel | null;
  onCheckConfirmation: () => Promise<void> | void;
  onClose: () => void;
  onStartNew: () => void;
};

/**
 * Progress of a direct bridge deposit once the lock was broadcast: the
 * widget model's bridge steps, the lock transaction, and "Check Again" when
 * its confirmation could not be read.
 */
export function IntentsBridgeStatusView({
  review,
  state,
  model,
  onCheckConfirmation,
  onClose,
  onStartNew,
}: IntentsBridgeStatusViewProps) {
  const { option, amount } = review;
  const { network } = option;
  const lockHash =
    state?.progress?.step === "lock" ? state.progress.hash : undefined;
  const isReceived = model?.state.status === "success";

  return (
    <DepositStatusView
      action={
        state?.isConfirmationUnknown ? (
          <RButton
            className={styles.action}
            isLoading={state.isBusy}
            onClick={onCheckConfirmation}
            size="large"
            tone="black"
          >
            Check Again
          </RButton>
        ) : undefined
      }
      amount={{
        // The bridge mints the locked amount 1:1.
        text: amount.toFormat(),
        symbol: INTENT_BRIDGE_DESTINATION.symbol,
        isEstimate: false,
      }}
      details={
        <>
          <DetailRow label="You sent">
            {`${amount.toFormat()} ${option.asset.symbol} on ${network.name}`}
          </DetailRow>
          {lockHash && (
            <Identity
              hash={lockHash}
              href={model?.sourceExplorerUrl ?? network.explorer.tx(lockHash)}
              label={`${network.name} deposit`}
            />
          )}
        </>
      }
      isFinished={Boolean(model?.isTerminal)}
      isReceived={isReceived}
      model={model}
      onClose={onClose}
      onStartNew={onStartNew}
    />
  );
}
