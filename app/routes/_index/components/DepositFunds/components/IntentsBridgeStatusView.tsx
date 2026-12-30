import { RButton } from "~/lib/atoms/RButton";
import type { IntentsBridgeReview } from "~/hooks/useIntentsDeposit";
import {
  INTENT_BRIDGE_DESTINATION,
  INTENT_BRIDGE_TIME_ESTIMATE,
} from "~/lib/intents/intentBridge";
import { toDisplayAddress } from "~/lib/intents/intentNetworks";
import type { UsdtBridgeState } from "~/providers/EthereumProvider/hooks/useUsdtBridge";
import type { TransactionWidgetModel } from "~/providers/TransactionsProvider/transactionWidget.helpers";

import { formatDepositAmount } from "./depositFormat";
import { DetailRow, MaskedAddress } from "./DepositParts";
import { getBridgeStageLabel } from "./depositSteps";
import {
  ArrivalDetails,
  DepositStatusView,
  Identity,
  ReceivedAmount,
} from "./IntentsStatusView";
import styles from "./IntentsStatusView.module.css";

type IntentsBridgeStatusViewProps = {
  review: IntentsBridgeReview;
  state: UsdtBridgeState | null;
  /** Same model the global widget renders for this deposit. */
  model: TransactionWidgetModel | null;
  onCheckConfirmation: () => Promise<void> | void;
  onClose: () => void;
  onExplore: () => void;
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
  onExplore,
}: IntentsBridgeStatusViewProps) {
  const { option, amount } = review;
  const { network } = option;
  const lockHash =
    state?.progress?.step === "lock" ? state.progress.hash : undefined;
  // The bridge mints the locked amount 1:1.
  const received = {
    text: formatDepositAmount(amount),
    symbol: INTENT_BRIDGE_DESTINATION.symbol,
    isEstimate: false,
  };

  return (
    <DepositStatusView
      action={
        state?.isConfirmationUnknown ? (
          <RButton
            className={styles.action}
            isLoading={state.isBusy}
            onClick={onCheckConfirmation}
            size="medium"
            tone="black"
          >
            Check Again
          </RButton>
        ) : undefined
      }
      amount={received}
      isFinished={Boolean(model?.isTerminal)}
      model={model}
      onClose={onClose}
      onExplore={onExplore}
      source={`${received.text} ${option.asset.symbol} on ${network.name}`}
      stageLabel={model ? getBridgeStageLabel(model) : null}
      stepDetails={[
        <>
          <DetailRow label="From">
            <MaskedAddress address={toDisplayAddress(review.sourceWallet)} />
          </DetailRow>
          {lockHash && (
            <Identity
              hash={lockHash}
              href={model?.sourceExplorerUrl ?? network.explorer.tx(lockHash)}
              label="Transaction"
            />
          )}
        </>,
        <>
          <DetailRow label="Route">mBridge</DetailRow>
          <DetailRow label="Expected">
            <ReceivedAmount amount={received} />
          </DetailRow>
          <DetailRow label="Arrival">{INTENT_BRIDGE_TIME_ESTIMATE}</DetailRow>
        </>,
        <ArrivalDetails
          amount={model?.state.status === "success" ? received : null}
          key="arrival"
          recipient={review.recipient}
        />,
      ]}
    />
  );
}
