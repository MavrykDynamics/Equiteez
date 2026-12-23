import { useId, useState } from "react";
import { BigNumber } from "bignumber.js";

import { RButton } from "~/lib/atoms/RButton";
import { RIcon } from "~/lib/atoms/RIcon";
import { RInput } from "~/lib/atoms/RInput/RInput";
import { RTokenIcon } from "~/lib/atoms/RTokenIcon";
import { RTooltip } from "~/lib/atoms/RTooltip/RTooltip";
import { RAmountInput } from "~/lib/molecules/RAmountInput";
import {
  RCustomDropdown,
  RDropdownBodyContent,
} from "~/lib/organisms/RCustomDropdown/RCustomDropdown";
import type { IntentsDepositController } from "~/hooks/useIntentsDeposit";
import {
  getIntentNetworkIcon,
  getIntentTokenIcon,
} from "~/lib/intents/intentAssetIcon";
import { INTENT_BRIDGE_TIME_ESTIMATE } from "~/lib/intents/intentBridge";
import { formatRawAmount, fromRawAmount } from "~/lib/intents/intentCatalog";
import { formatTimeEstimate } from "~/lib/intents/intentQuote";
import type { EthereumContext } from "~/providers/EthereumProvider/ethereum.provider.types";
import { RAlert } from "~/templates/Alert/RAlert";

import {
  AccountAvatar,
  feeExplanation,
  RouteCard,
  shortenHash,
  TokenNetworkIcon,
  WalletAvatar,
  WalletGlyph,
} from "./DepositParts";
import { formatTokenBalance } from "./intentPickers";
import type { IntentsPickerKind } from "./IntentsPickerView";
import {
  IntentsSlippagePanel,
  IntentsSlippageToggle,
} from "./IntentsSlippageControl";
import { IntentsSourceWalletField } from "./IntentsSourceWalletField";
import { IntentsTokenMenu } from "./IntentsTokenMenu";
import styles from "./IntentsView.module.css";

type IntentsDetailsStepProps = {
  deposit: IntentsDepositController;
  ethereumWallet: EthereumContext;
  /** Connector logo of the EVM wallet, when it has one. */
  walletIcon?: string;
  /** Mavryk balance of the token received; omitted while unknown. */
  receiveBalance?: BigNumber;
  isMavrykBusy: boolean;
  /** Returns to the wallets step when the Equiteez wallet disconnected. */
  onConnectWallets: () => void;
  onReview: () => Promise<void> | void;
  onOpenPicker: (kind: IntentsPickerKind) => void;
  reviewError?: string | null;
};

/**
 * Step 2. Deposit: what to send (token and network in one picker), the
 * amount, what arrives on Mavryk, and the price. Refunds go to the sending
 * wallet, else to a pasted address on the source network. USDT on the bridge
 * chain goes through the direct WrapBridge: 1:1, the network fee instead of
 * a price, no slippage or refund address, and a connected EVM wallet.
 */
export function IntentsDetailsStep({
  deposit,
  ethereumWallet,
  walletIcon,
  receiveBalance,
  isMavrykBusy,
  onConnectWallets,
  onReview,
  onOpenPicker,
  reviewError,
}: IntentsDetailsStepProps) {
  const [isTokenMenuOpen, setIsTokenMenuOpen] = useState(false);
  const [isSlippageOpen, setIsSlippageOpen] = useState(false);
  const refundId = useId();
  const slippagePanelId = useId();
  const {
    catalog,
    catalogError,
    isBridgeOnly,
    selected,
    network,
    destination,
    isBridge,
    bridgeEstimate,
    recipient,
    canWalletSend,
    sourceWallet,
    sendingWalletName,
    sourceBalance,
    amount,
    setAmount,
    amountError,
    slippageBps,
    setSlippageBps,
    slippageError,
    refundInput,
    setRefundInput,
    refundError,
    isRefundFromWallet,
    isRefundConfirmed,
    setIsRefundConfirmed,
    preview,
    previewStatus,
    previewError,
    refetchPreview,
    canReview,
    isPreparingReview,
    isWrongNetwork,
    isSwitching,
    networkError,
    switchToSource,
  } = deposit;

  // The bridge is always offered, so the form never waits on 1Click.
  if (!selected || !network)
    return (
      <div className={styles.step}>
        <RAlert header="Deposits are unavailable" role="alert">
          {catalog.status === "error"
            ? `${
                catalog.error?.code === "METADATA_DISABLED"
                  ? "Cross-chain deposits are turned off on this deployment."
                  : "The cross-chain deposit service is unavailable right now."
              } From Mavryk still works.${
                catalog.error?.requestId
                  ? ` (Request ID: ${catalog.error.requestId})`
                  : ""
              }`
            : `${catalogError ?? "No source assets are available right now."} From Mavryk still works.`}
        </RAlert>
        {catalog.status === "error" && (
          <RButton
            className={styles.primaryAction}
            onClick={() => void catalog.refetch()}
            size="large"
            tone="black"
            variant="secondary"
          >
            Try Again
          </RButton>
        )}
      </div>
    );

  const settlement = catalog.settlement;
  const { asset } = selected;
  const symbol = asset.symbol;
  const isBusy =
    ethereumWallet.isConnecting ||
    ethereumWallet.isReconnecting ||
    isMavrykBusy ||
    isPreparingReview;
  const destinationAmount = (raw: string) =>
    `${formatRawAmount(raw, destination?.decimals ?? 6)} ${destination?.symbol ?? ""}`.trim();
  const destinationIcon = (size: "small" | "medium") => (
    <RTokenIcon
      label={destination?.symbol ?? "?"}
      size={size}
      src={getIntentTokenIcon(destination?.symbol)}
    />
  );
  const sourceIcon = (
    <TokenNetworkIcon
      network={
        <RTokenIcon
          label={network.name}
          size="small"
          src={getIntentNetworkIcon(network.key)}
        />
      }
      token={
        <RTokenIcon
          label={symbol}
          size="medium"
          src={getIntentTokenIcon(symbol, asset.coingeckoId)}
        />
      }
    />
  );
  const balanceText = !canWalletSend
    ? "—"
    : sourceBalance.status === "ready" && sourceBalance.balance
      ? formatTokenBalance(sourceBalance.balance)
      : sourceBalance.status === "loading"
        ? "Loading…"
        : sourceBalance.status === "error"
          ? "Unavailable"
          : "—";
  const timeEstimate = formatTimeEstimate(preview?.providerTimeEstimateSeconds);
  const readyPreview =
    !isBridge && previewStatus === "ready" ? preview : undefined;
  // The bridge mints the locked amount 1:1.
  const bridgeAmount = isBridge && amount && !amountError ? amount : undefined;
  const receiveAmount = readyPreview
    ? fromRawAmount(
        readyPreview.destinationAmountOut,
        destination?.decimals ?? 6
      )
    : bridgeAmount;
  const bridgeFee = bridgeEstimate.isLoading
    ? "Calculating…"
    : bridgeEstimate.fee
      ? `≈ ${bridgeEstimate.fee} ${bridgeEstimate.symbol}`
      : "Paid in your wallet";

  const hasRecipient = Boolean(recipient);
  // Only a connected wallet can call the bridge contract.
  const needsEvmWallet = hasRecipient && isBridge && !canWalletSend;
  const handlePrimaryAction = async () => {
    if (!hasRecipient || needsEvmWallet) return onConnectWallets();
    if (canReview && !isBusy) await onReview();
  };

  return (
    <div className={styles.step} data-step="details">
      <RouteCard
        from={{
          icon: (
            <WalletAvatar
              src={
                canWalletSend && network.family === "evm"
                  ? walletIcon
                  : undefined
              }
            />
          ),
          label: canWalletSend
            ? (sendingWalletName ?? "Your wallet")
            : "Any Wallet",
          value:
            canWalletSend && sourceWallet
              ? shortenHash(sourceWallet)
              : "Wallet or exchange",
        }}
        to={{
          icon: <AccountAvatar />,
          label: "Mavryk Wallet",
          value: recipient ? shortenHash(recipient) : "Not Connected",
        }}
      />

      <IntentsSourceWalletField
        disabled={isBusy}
        network={network}
        onChooseWallet={() => onOpenPicker("wallet")}
      />

      {isBridgeOnly && (
        <div className={styles.networkNotice} role="status">
          <span>
            Other networks are unavailable right now. You can still deposit{" "}
            {symbol} from {network.name}.
          </span>
          {catalog.status === "error" && (
            <RButton
              onClick={() => void catalog.refetch()}
              size="small"
              tone="black"
              variant="secondary"
            >
              Try Again
            </RButton>
          )}
        </div>
      )}

      <div className={styles.field}>
        <RCustomDropdown
          className={styles.tokenDropdown}
          disabled={isBusy}
          isOpen={isTokenMenuOpen}
          onOpenChange={setIsTokenMenuOpen}
        >
          <RAmountInput
            amount={amount}
            balance={
              <>
                <WalletGlyph label="Balance" />
                <span
                  role={
                    !canWalletSend || sourceBalance.status === "ready"
                      ? undefined
                      : "status"
                  }
                >
                  {balanceText}
                </span>
                {canWalletSend && sourceBalance.status === "error" && (
                  <button
                    className={styles.inlineAction}
                    onClick={() => void sourceBalance.refetch()}
                    type="button"
                  >
                    Retry
                  </button>
                )}
                {canWalletSend && (
                  <button
                    aria-label={`Use maximum ${symbol} balance`}
                    className={styles.inlineAction}
                    disabled={sourceBalance.status !== "ready" || isBusy}
                    onClick={() =>
                      setAmount(
                        sourceBalance.balance?.decimalPlaces(
                          Math.min(asset.decimals, 8),
                          BigNumber.ROUND_DOWN
                        )
                      )
                    }
                    type="button"
                  >
                    Max
                  </button>
                )}
              </>
            }
            decimals={asset.decimals}
            disabled={isBusy}
            label="Send"
            onChange={setAmount}
            onTokenClick={() => setIsTokenMenuOpen((isOpen) => !isOpen)}
            token={{ symbol, icon: sourceIcon }}
          />
          <RDropdownBodyContent
            aria-label="Select token"
            className={styles.tokenMenu}
          >
            <IntentsTokenMenu
              deposit={deposit}
              onDone={() => setIsTokenMenuOpen(false)}
            />
          </RDropdownBodyContent>
        </RCustomDropdown>
        {amount && amountError && (
          <span className={styles.error} role="alert">
            {amountError}
          </span>
        )}
      </div>

      <RAmountInput
        amount={receiveAmount}
        balance={
          receiveBalance ? (
            <>
              <WalletGlyph label="Mavryk balance" />
              <span>{formatTokenBalance(receiveBalance)}</span>
            </>
          ) : undefined
        }
        decimals={destination?.decimals ?? 6}
        isAmountDisabled
        label="Receive"
        onChange={() => undefined}
        token={{
          symbol: destination?.symbol ?? "—",
          icon: destinationIcon("medium"),
        }}
      />

      {!isRefundFromWallet && (
        <div className={styles.field}>
          <label className={styles.fieldLabel} htmlFor={refundId}>
            Refund address on {network.name}
          </label>
          <RInput
            aria-describedby={`${refundId}-hint`}
            aria-invalid={Boolean(refundError) || undefined}
            autoComplete="off"
            disabled={isBusy}
            id={refundId}
            onChange={(event) => setRefundInput(event.target.value)}
            placeholder={network.addressPlaceholder}
            spellCheck={false}
            value={refundInput}
          />
          {refundError ? (
            <span className={styles.error} role="alert">
              {refundError}
            </span>
          ) : (
            <span className={styles.hint} id={`${refundId}-hint`}>
              If the swap cannot complete, 1Click refunds here. Use your own
              wallet: a refund to an exchange address may never reach you.
            </span>
          )}
          {refundInput.trim() && !refundError && (
            <label className={styles.hint}>
              <input
                checked={isRefundConfirmed}
                disabled={isBusy}
                onChange={(event) => setIsRefundConfirmed(event.target.checked)}
                type="checkbox"
              />{" "}
              I control this {network.name} address
              {network.hasChecksum
                ? "."
                : ". It has no checksum, so I checked it character by character."}
            </label>
          )}
        </div>
      )}

      {previewStatus === "loading" && (
        <p className={styles.hint} role="status">
          Getting a price…
        </p>
      )}
      {previewStatus === "error" && previewError && (
        <div className={styles.networkNotice} role="alert">
          <span>{previewError}</span>
          <RButton
            onClick={() => void refetchPreview()}
            size="small"
            tone="black"
            variant="secondary"
          >
            Retry
          </RButton>
        </div>
      )}

      {bridgeAmount && (
        <div className={styles.quote}>
          <dl aria-label="Estimate" className={styles.quoteRows}>
            <div className={styles.quoteRow}>
              <dt>Network fee</dt>
              <dd>{bridgeFee}</dd>
            </div>
            <div className={styles.quoteRow}>
              <dt>Estimated Time</dt>
              <dd>{INTENT_BRIDGE_TIME_ESTIMATE}</dd>
            </div>
          </dl>
        </div>
      )}

      {readyPreview && (
        <div className={styles.quote}>
          <dl aria-label="Estimate" className={styles.quoteRows}>
            <div className={styles.quoteRow}>
              <dt>Minimum received</dt>
              <dd>
                {destinationAmount(readyPreview.destinationMinAmountOut)}
                {destinationIcon("small")}
              </dd>
            </div>
            <div className={styles.quoteRow}>
              <dt>Fee</dt>
              <dd>
                <RTooltip content={feeExplanation}>
                  <span
                    aria-label={`Fee. ${feeExplanation}`}
                    className={styles.fee}
                    // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
                    tabIndex={0}
                  >
                    {readyPreview.withdrawFee &&
                    readyPreview.withdrawFee !== "0"
                      ? `${formatRawAmount(readyPreview.withdrawFee, settlement?.decimals ?? 6)} ${settlement?.symbol ?? ""}`
                      : "Included"}
                    <RIcon name="info" size="small" />
                  </span>
                </RTooltip>
              </dd>
            </div>
            <div className={styles.quoteRow}>
              <dt>Max slippage</dt>
              <dd>
                <IntentsSlippageToggle
                  disabled={isBusy}
                  isOpen={isSlippageOpen}
                  onToggle={() => setIsSlippageOpen((isOpen) => !isOpen)}
                  panelId={slippagePanelId}
                  slippageBps={slippageBps}
                />
              </dd>
            </div>
          </dl>
          {isSlippageOpen && (
            <IntentsSlippagePanel
              disabled={isBusy}
              id={slippagePanelId}
              onChange={setSlippageBps}
              slippageBps={slippageBps}
            />
          )}
          {timeEstimate && (
            <dl aria-label="Timing" className={styles.quoteRows}>
              <div className={styles.quoteRow}>
                <dt>Estimated Time</dt>
                <dd>{timeEstimate}</dd>
              </div>
            </dl>
          )}
        </div>
      )}

      {slippageError && (
        <span className={styles.error} role="alert">
          {slippageError}
        </span>
      )}
      {isWrongNetwork && (
        <div className={styles.networkNotice}>
          <span>
            Your wallet is on another network. Switch to {network.name} to send{" "}
            {symbol}.
          </span>
          <RButton
            isLoading={isSwitching}
            onClick={switchToSource}
            size="small"
            tone="black"
            variant="secondary"
          >
            Switch to {network.name}
          </RButton>
        </div>
      )}
      {(networkError || reviewError || ethereumWallet.error) && (
        <RAlert header="Something went wrong" role="alert" type="error">
          {reviewError ?? networkError ?? ethereumWallet.error}
        </RAlert>
      )}

      <RButton
        className={styles.primaryAction}
        disabled={hasRecipient && !needsEvmWallet && !canReview}
        isLoading={isBusy}
        onClick={handlePrimaryAction}
        size="large"
        tone="black"
      >
        {!hasRecipient
          ? "Connect Mavryk Wallet"
          : needsEvmWallet
            ? "Connect EVM Wallet"
            : "Review Deposit"}
      </RButton>
    </div>
  );
}
