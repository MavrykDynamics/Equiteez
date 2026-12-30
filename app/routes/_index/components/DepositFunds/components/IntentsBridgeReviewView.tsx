import type { IntentsBridgeReview } from "~/hooks/useIntentsDeposit";
import {
  INTENT_BRIDGE_DESTINATION,
  INTENT_BRIDGE_TIME_ESTIMATE,
} from "~/lib/intents/intentBridge";
import { toDisplayAddress } from "~/lib/intents/intentNetworks";
import type { UsdtBridgeState } from "~/providers/EthereumProvider/hooks/useUsdtBridge";
import { RAlert } from "~/templates/Alert/RAlert";

import { formatDepositAmount } from "./depositFormat";
import { DetailRow } from "./DepositParts";
import { DepositReview, NetworkRow } from "./DepositReview";

type IntentsBridgeReviewViewProps = {
  review: IntentsBridgeReview;
  /** The running bridge deposit, once Confirm was pressed. */
  state: UsdtBridgeState | null;
  /** Network fee estimate, e.g. "0.000012"; null while unknown. */
  fee: string | null;
  feeSymbol: string;
  error: string | null;
  /** Connector name of the EVM wallet, e.g. "MetaMask". */
  walletName?: string;
  onConfirm: () => Promise<void> | void;
  onCheckConfirmation: () => Promise<void> | void;
  onBack: () => void;
  onClose: () => void;
};

/** What the wallet is doing while the deposit runs, one label per signature. */
function getBusyLabel(state: UsdtBridgeState | null, symbol: string) {
  if (!state?.isBusy) return null;
  const { progress } = state;
  if (!progress) return "Preparing Your Deposit…";
  const isSignature = progress.status === "signature";
  if (progress.step === "approve")
    return isSignature
      ? `Approve ${symbol} In Your Wallet…`
      : "Waiting For The Approval…";
  return isSignature ? "Confirm In Your Wallet…" : "Sending Your Deposit…";
}

/** viem's short message of a request declined in the wallet. */
const isRejection = (error: string) => /user (rejected|denied)/i.test(error);

/**
 * Review of a direct bridge deposit, in the layout of the 1Click review:
 * the wallet locks USDT in the WrapBridge (after an approval when needed)
 * and the bridge mints wUSDT 1:1 on Mavryk. There is no deposit address,
 * held rate or refund: the wallet's own transactions either lock or revert.
 */
export function IntentsBridgeReviewView({
  review,
  state,
  fee,
  feeSymbol,
  error,
  walletName,
  onConfirm,
  onCheckConfirmation,
  onBack,
  onClose,
}: IntentsBridgeReviewViewProps) {
  const { option, amount, recipient, sourceWallet } = review;
  const { asset, network } = option;
  const destinationSymbol = INTENT_BRIDGE_DESTINATION.symbol;
  const isBusy = Boolean(state?.isBusy);
  const isConfirmationUnknown = Boolean(state?.isConfirmationUnknown);
  const amountText = formatDepositAmount(amount);
  // The bridge mints the locked amount 1:1.
  const received = `${amountText} ${destinationSymbol}`;

  return (
    <DepositReview
      action={
        isConfirmationUnknown
          ? { label: "Check Again", onClick: onCheckConfirmation }
          : {
              label: error ? "Try Again" : "Confirm Deposit",
              onClick: onConfirm,
            }
      }
      alerts={
        error && !isBusy ? (
          <RAlert role="alert" type="error" variant="message">
            {isRejection(error)
              ? `You rejected the request in ${walletName ?? "your wallet"}. Nothing was sent.`
              : error}
          </RAlert>
        ) : undefined
      }
      busyLabel={getBusyLabel(state, asset.symbol)}
      destinationSymbol={destinationSymbol}
      details={
        <>
          <NetworkRow network={network} />
          <DetailRow
            hint="Paid in your wallet to the source network. Equiteez charges no additional fees."
            label="Network fee"
          >
            {fee ? `≈ ${fee} ${feeSymbol}` : "Paid in your wallet"}
          </DetailRow>
          <DetailRow label="Estimated time">
            {INTENT_BRIDGE_TIME_ESTIMATE}
          </DetailRow>
        </>
      }
      isLocked={isBusy}
      minimum={received}
      minimumHint="mBridge issues the same amount on Mavryk, one for one, so what you get is fixed."
      onBack={onBack}
      onClose={onClose}
      option={option}
      received={received}
      recipient={recipient}
      sender={toDisplayAddress(sourceWallet)}
      sent={`${amountText} ${asset.symbol}`}
    />
  );
}
