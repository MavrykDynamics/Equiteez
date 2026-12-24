import { RButton } from "~/lib/atoms/RButton";
import { RTokenIcon } from "~/lib/atoms/RTokenIcon";
import type { IntentsBridgeReview } from "~/hooks/useIntentsDeposit";
import {
  getIntentNetworkIcon,
  getIntentTokenIcon,
} from "~/lib/intents/intentAssetIcon";
import {
  INTENT_BRIDGE_DESTINATION,
  INTENT_BRIDGE_TIME_ESTIMATE,
} from "~/lib/intents/intentBridge";
import type { UsdtBridgeState } from "~/providers/EthereumProvider/hooks/useUsdtBridge";
import { RAlert } from "~/templates/Alert/RAlert";

import {
  AccountAvatar,
  DepositModalHeader,
  DetailRow,
  DotsLoader,
  ReviewCard,
  RouteCard,
  shortenHash,
  ValueWithIcon,
} from "./DepositParts";
import styles from "./IntentsQuoteView.module.css";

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

/** Busy button label: the design's "Confirm In Your Wallet", per signature. */
function getBusyLabel(state: UsdtBridgeState | null, symbol: string) {
  const progress = state?.progress;
  if (progress?.step === "approve" && progress.status === "signature")
    return `Approve ${symbol} In Your Wallet`;
  return "Confirm In Your Wallet";
}

/** What the wallet is doing while the deposit runs. */
function getProgressLabel(state: UsdtBridgeState | null) {
  const progress = state?.isBusy ? state.progress : undefined;
  if (!state?.isBusy) return null;
  if (!progress) return "Preparing your deposit…";
  if (progress.step === "approve")
    return progress.status === "signature"
      ? "Approve USDT in your wallet…"
      : "Waiting for the approval…";
  return progress.status === "signature"
    ? "Confirm the deposit in your wallet…"
    : "Sending your deposit…";
}

/**
 * Review of a direct bridge deposit, in the layout of the 1Click review:
 * the wallet locks USDT in the WrapBridge (after an approval when needed)
 * and the bridge mints wUSDT 1:1 on Mavryk. There is no deposit address,
 * price or refund: the wallet's own transactions either lock or revert.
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
  const destination = INTENT_BRIDGE_DESTINATION;
  const isBusy = Boolean(state?.isBusy);
  const isConfirmationUnknown = Boolean(state?.isConfirmationUnknown);
  const progressLabel = getProgressLabel(state);
  const amountText = amount.toFormat();
  const received = `${amountText} ${destination.symbol}`;
  const destinationIcon = (size: "small" | "large") => (
    <RTokenIcon
      label={destination.symbol}
      size={size}
      src={getIntentTokenIcon(destination.symbol)}
    />
  );

  return (
    <div className={styles.screen}>
      <DepositModalHeader
        isBackDisabled={isBusy}
        onBack={onBack}
        onClose={onClose}
        title="Review Deposit"
      />

      <RouteCard
        from={{
          icon: destinationIcon("large"),
          label: "Receiving",
          value: received,
        }}
        to={{
          icon: <AccountAvatar />,
          label: "To",
          value: shortenHash(recipient),
        }}
      />

      <ReviewCard
        details={
          <>
            <DetailRow label="From">
              {`${shortenHash(sourceWallet)} · ${walletName ?? "Wallet"}`}
            </DetailRow>
            <DetailRow label="Network">
              <ValueWithIcon
                icon={
                  <RTokenIcon
                    label={network.name}
                    size="small"
                    src={getIntentNetworkIcon(network.key)}
                  />
                }
              >
                {network.name}
              </ValueWithIcon>
            </DetailRow>
            <DetailRow label="Fee">
              {fee ? `≈ ${fee} ${feeSymbol}` : "Paid in your wallet"}
            </DetailRow>
            <DetailRow label="Estimated Time">
              {INTENT_BRIDGE_TIME_ESTIMATE}
            </DetailRow>
          </>
        }
        label="Deposit request"
        summary={
          <>
            <DetailRow label="You Send">
              <ValueWithIcon
                icon={
                  <RTokenIcon
                    label={asset.symbol}
                    size="small"
                    src={getIntentTokenIcon(asset.symbol, asset.coingeckoId)}
                  />
                }
              >
                {`${amountText} ${asset.symbol}`}
              </ValueWithIcon>
            </DetailRow>
            {/* The bridge mints the locked amount 1:1. */}
            <DetailRow label="Minimum Received">
              <ValueWithIcon icon={destinationIcon("small")}>
                {received}
              </ValueWithIcon>
            </DetailRow>
          </>
        }
      />

      {error && (
        <RAlert header="Something went wrong" role="alert" type="error">
          {error}
        </RAlert>
      )}

      <div className={styles.actions}>
        {isConfirmationUnknown && !isBusy ? (
          <RButton
            className={styles.action}
            onClick={onCheckConfirmation}
            size="large"
            tone="black"
          >
            Check Again
          </RButton>
        ) : isBusy ? (
          <RButton
            aria-busy="true"
            className={styles.action}
            disabled
            iconLeft={<DotsLoader />}
            size="large"
            tone="black"
          >
            {getBusyLabel(state, asset.symbol)}
          </RButton>
        ) : (
          <RButton
            className={styles.action}
            onClick={onConfirm}
            size="large"
            tone="black"
          >
            Confirm Deposit
          </RButton>
        )}
        <p
          className={styles.caption}
          role={progressLabel ? "status" : undefined}
        >
          {progressLabel ?? (
            <>
              Transfers are irreversible.
              <br />
              Tokens arrive in your Mavryk wallet automatically.
            </>
          )}
        </p>
      </div>
    </div>
  );
}
