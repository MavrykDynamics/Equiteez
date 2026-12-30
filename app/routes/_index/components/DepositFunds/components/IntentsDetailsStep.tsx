import { useId, useState, type ReactNode } from "react";
import { BigNumber } from "bignumber.js";
import { useDebounce } from "use-debounce";

import { INTENTS_PREVIEW_DEBOUNCE_MS } from "~/consts/intents";
import { RButton } from "~/lib/atoms/RButton";
import { RInput } from "~/lib/atoms/RInput/RInput";
import { RTokenIcon } from "~/lib/atoms/RTokenIcon";
import { RAmountInput } from "~/lib/molecules/RAmountInput";
import {
  RCustomDropdown,
  RDropdownBodyContent,
} from "~/lib/organisms/RCustomDropdown/RCustomDropdown";
import type { IntentsDepositController } from "~/hooks/useIntentsDeposit";
import { getIntentTokenIcon } from "~/lib/intents/intentAssetIcon";
import {
  INTENT_BRIDGE_TIME_ESTIMATE,
  isIntentBridgeOption,
} from "~/lib/intents/intentBridge";
import { fromRawAmount } from "~/lib/intents/intentCatalog";
import type { EthereumContext } from "~/providers/EthereumProvider/ethereum.provider.types";
import { RAlert } from "~/templates/Alert/RAlert";

import {
  formatArrivalEstimate,
  formatDepositAmount,
  formatDepositRate,
  formatEstimatedAmount,
  getHowItWorks,
} from "./depositFormat";
import {
  ArrivalRow,
  MavrykTokenNetworkIcon,
  PoweredBy,
  SourceTokenIcon,
  WalletGlyph,
} from "./DepositParts";
import { formatTokenBalance } from "./intentPickers";
import { IntentsCoinNetworkFields } from "./IntentsCoinNetworkFields";
import { IntentsFromCard } from "./IntentsFromCard";
import type { IntentsPickerKind } from "./IntentsPickerView";
import {
  IntentsSlippagePanel,
  IntentsSlippageToggle,
} from "./IntentsSlippageControl";
import { IntentsTokenMenu } from "./IntentsTokenMenu";
import styles from "./IntentsView.module.css";
import { useMenuSpace } from "./useMenuSpace";

/**
 * "wallet": a connected wallet sends, the token (with its network) is picked
 * in the deposit card. "external": any other wallet or an exchange pays a
 * deposit address, for a coin and then a network.
 */
export type IntentsSendMode = "wallet" | "external";

export type IntentsDetailsStepProps = {
  mode: IntentsSendMode;
  deposit: IntentsDepositController;
  ethereumWallet: EthereumContext;
  /** Connector name and logo of the EVM wallet, when it has them. */
  walletName: string | undefined;
  walletIcon?: string;
  /** Mavryk balance of the token received; omitted while unknown. */
  receiveBalance?: BigNumber;
  isMavrykBusy: boolean;
  /**
   * The user picked the asset. Until then the controller's default selection
   * is not shown as a choice.
   */
  isTokenPicked: boolean;
  onTokenPicked: () => void;
  /** Coin of the external flow; null until picked. */
  coin: string | null;
  onCoinChange: (coin: string) => void;
  onConnectMavryk: () => Promise<void> | void;
  /** Opens "Connect A Wallet". */
  onConnectWallet: () => void;
  /** Continues with the external form, with the asset picked here or not. */
  onSendExternal: (isKeepingPick?: boolean) => void;
  onReview: () => Promise<void> | void;
  onOpenPicker: (kind: IntentsPickerKind) => void;
  reviewError?: string | null;
};

/** "1 USDC ≈ 0.99999 wUSDT", or why there is no rate yet. */
function RateRow({
  source,
  destinationSymbol,
  rate,
  isExact,
  children,
}: {
  source: { symbol: string; coingeckoId: string | null } | null;
  destinationSymbol: string;
  rate: BigNumber | null;
  isExact: boolean;
  children: ReactNode;
}) {
  if (!source || !rate)
    return (
      <p className={styles.rate} role="status">
        {children}
      </p>
    );
  return (
    <p className={styles.rate}>
      <span>1</span>
      <RTokenIcon
        label={source.symbol}
        size="small"
        src={getIntentTokenIcon(source.symbol, source.coingeckoId)}
      />
      <span>{source.symbol}</span>
      <span className={styles.rateSign}>{isExact ? "=" : "≈"}</span>
      <span>{formatDepositRate(rate)}</span>
      <RTokenIcon
        label={destinationSymbol}
        size="small"
        src={getIntentTokenIcon(destinationSymbol)}
      />
      <span>{destinationSymbol}</span>
    </p>
  );
}

/**
 * Step 2. Deposit, and its variant for an external wallet: what to send, the
 * amount, the rate and what arrives on Mavryk. Refunds go to the sending
 * wallet, else to a pasted address on the source network. USDT on the bridge
 * chain goes through the direct WrapBridge: 1:1, no price, slippage or
 * refund address, and only from a connected EVM wallet.
 */
export function IntentsDetailsStep({
  mode,
  deposit,
  ethereumWallet,
  walletName,
  walletIcon,
  receiveBalance,
  isMavrykBusy,
  isTokenPicked,
  onTokenPicked,
  coin,
  onCoinChange,
  onConnectMavryk,
  onConnectWallet,
  onSendExternal,
  onReview,
  onOpenPicker,
  reviewError,
}: IntentsDetailsStepProps) {
  // A coin that still needs its network opens the list, as after its pick.
  const [openMenu, setOpenMenu] = useState<string | null>(() =>
    mode === "external" && coin && !isTokenPicked && !deposit.isBridgeOnly
      ? "network"
      : null
  );
  const [isSlippageOpen, setIsSlippageOpen] = useState(false);
  const { formRef, contentRef, formStyle } = useMenuSpace(openMenu);
  const refundId = useId();
  const slippagePanelId = useId();
  const {
    catalog,
    catalogError,
    isBridgeOnly,
    selected,
    destination,
    recipient,
    canWalletSend,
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
  } = deposit;
  // An amount is judged once typing pauses, like the price request.
  const [settledAmount] = useDebounce(amount, INTENTS_PREVIEW_DEBOUNCE_MS);

  const isExternal = mode === "external";
  // Without 1Click the direct bridge is the only route: nothing to pick.
  const isPicked = isExternal
    ? isTokenPicked &&
      !isIntentBridgeOption(selected) &&
      selected?.asset.symbol === coin
    : isTokenPicked || isBridgeOnly;
  const option = isPicked ? selected : undefined;
  const network = option?.network;
  const symbol = option?.asset.symbol ?? "";
  const isBridge = isIntentBridgeOption(option);
  const isBusy =
    ethereumWallet.isConnecting ||
    ethereumWallet.isReconnecting ||
    isMavrykBusy ||
    isPreparingReview;

  // The bridge is always offered, so the form never waits on 1Click.
  if (!selected)
    return (
      <RAlert role="alert" type="error" variant="message">
        {catalogError ?? "Deposits from other networks are unavailable."} From
        Mavryk still works.
      </RAlert>
    );

  // The connected wallet's balance decides the two balance messages.
  const balance =
    option && canWalletSend && sourceBalance.status === "ready"
      ? sourceBalance.balance
      : undefined;
  const hasNoBalance = Boolean(balance?.isZero());
  const isOverBalance = Boolean(balance && amount?.gt(balance));

  const destinationSymbol = destination?.symbol ?? "wUSDT";
  const readyPreview =
    option && !isBridge && previewStatus === "ready" ? preview : undefined;
  const receiveAmount = readyPreview
    ? fromRawAmount(
        readyPreview.destinationAmountOut,
        destination?.decimals ?? 6
      )
    : // The bridge mints the locked amount 1:1.
      isBridge && amount && (!amountError || isOverBalance)
      ? amount
      : null;
  const rate = isBridge
    ? new BigNumber(1)
    : receiveAmount && amount?.gt(0)
      ? receiveAmount.div(amount)
      : null;
  const timeEstimate = isBridge
    ? INTENT_BRIDGE_TIME_ESTIMATE
    : formatArrivalEstimate(readyPreview?.providerTimeEstimateSeconds);

  const isAmountSettled = settledAmount === amount;
  const hasAmount = Boolean(amount?.gt(0));
  const handleMax = () =>
    setAmount(
      balance?.decimalPlaces(
        Math.min(option?.asset.decimals ?? 0, 8),
        BigNumber.ROUND_DOWN
      )
    );

  let amountMessage: ReactNode = null;
  if (hasNoBalance)
    amountMessage = (
      <>
        No {symbol} on {network?.name} in this wallet. Choose another token
        {isBridge || isBridgeOnly ? (
          "."
        ) : (
          <>
            {" or "}
            <button
              className={styles.messageLink}
              disabled={isBusy}
              onClick={() => onSendExternal(true)}
              type="button"
            >
              send from an external wallet
            </button>
            .
          </>
        )}
      </>
    );
  else if (isOverBalance && balance && isAmountSettled)
    amountMessage = (
      <>
        Only {formatTokenBalance(balance)} {symbol} available.{" "}
        <button
          className={styles.messageLink}
          disabled={isBusy}
          onClick={handleMax}
          type="button"
        >
          Use max
        </button>
      </>
    );
  else if (option && hasAmount && amountError && !isOverBalance)
    amountMessage = isAmountSettled ? amountError : null;

  const hasRecipient = Boolean(recipient);
  // Only a connected wallet can call the bridge contract; other tokens can
  // be paid to a deposit address without one.
  const needsEvmWallet =
    hasRecipient &&
    !isExternal &&
    !canWalletSend &&
    !ethereumWallet.isConnected &&
    (isBridge || !option);
  const isRefundShown = Boolean(option) && !isRefundFromWallet;
  const isRefundMissing =
    isRefundShown && (!refundInput.trim() || Boolean(refundError));
  const primaryLabel = !hasRecipient
    ? "Connect Mavryk Wallet"
    : needsEvmWallet
      ? "Connect Wallet"
      : !option
        ? "Select A Token"
        : !hasAmount
          ? "Enter An Amount"
          : isOverBalance
            ? "Not Enough Balance"
            : isRefundMissing
              ? "Add A Refund Address"
              : isRefundShown && !isRefundConfirmed
                ? "Confirm The Refund Address"
                : "Review Deposit";
  const handlePrimaryAction = async () => {
    if (!hasRecipient) return onConnectMavryk();
    if (needsEvmWallet) return onConnectWallet();
    if (option && canReview && !isBusy) await onReview();
  };

  // Over the balance the amount is the problem to fix, not the price.
  const hasPreviewError =
    Boolean(option) && !isBridge && !isOverBalance && previewStatus === "error";
  const isAmountWrong = isOverBalance
    ? previewStatus !== "loading"
    : Boolean(amountError);
  const rateNote = !option
    ? "Select a token to see the rate"
    : !hasAmount
      ? "Enter an amount to see the rate"
      : hasPreviewError
        ? "No rate right now"
        : isAmountWrong
          ? "Change the amount to see the rate"
          : isRefundMissing
            ? "Add a refund address to see the rate"
            : "Getting the rate…";

  const hasPriceProblem =
    Boolean(option) &&
    !isBridge &&
    (hasPreviewError || Boolean(reviewError) || isSlippageOpen);
  // A connected EVM wallet that can't call the token's network still works:
  // the deposit address can be paid from it by hand.
  const isAddressOnly =
    !isExternal &&
    Boolean(option) &&
    !isBridge &&
    !canWalletSend &&
    network?.family === "evm" &&
    ethereumWallet.isConnected;

  const amountCard = (
    <RAmountInput
      amount={option ? amount : undefined}
      balance={
        isExternal ||
        isAddressOnly ||
        (option && !canWalletSend) ? undefined : (
          <>
            <WalletGlyph label="Balance" size={14} />
            <span
              role={
                option && sourceBalance.status !== "ready"
                  ? "status"
                  : undefined
              }
            >
              {!option
                ? "0.00"
                : balance
                  ? formatTokenBalance(balance)
                  : sourceBalance.status === "error"
                    ? "Unavailable"
                    : "Loading…"}
            </span>
            {option && sourceBalance.status === "error" ? (
              <button
                className={styles.inlineAction}
                onClick={() => void sourceBalance.refetch()}
                type="button"
              >
                Retry
              </button>
            ) : (
              <button
                aria-label={
                  option ? `Use maximum ${symbol} balance` : undefined
                }
                className={styles.inlineAction}
                disabled={!balance?.gt(0) || isBusy}
                onClick={handleMax}
                type="button"
              >
                Max
              </button>
            )}
          </>
        )
      }
      decimals={option?.asset.decimals ?? 6}
      disabled={isBusy}
      isAmountDisabled={!option}
      isTokenMenuOpen={openMenu === "token"}
      label="You deposit"
      onChange={setAmount}
      onTokenClick={
        isExternal
          ? undefined
          : () =>
              setOpenMenu((current) => (current === "token" ? null : "token"))
      }
      token={
        option
          ? {
              symbol,
              icon: <SourceTokenIcon option={option} />,
              subtitle: option.network.name,
            }
          : null
      }
      tokenPlaceholder={{ title: "Select Token", subtitle: "Any network" }}
    />
  );

  return (
    <div
      className={styles.step}
      data-step="details"
      ref={formRef}
      style={formStyle}
    >
      {isExternal ? (
        <div className={styles.externalFields}>
          <IntentsCoinNetworkFields
            coin={coin}
            disabled={isBusy}
            isLoading={catalog.status === "loading"}
            menuContentRef={contentRef}
            onCoinChange={onCoinChange}
            onNetworkChange={(assetId) => {
              deposit.selectAsset(assetId);
              onTokenPicked();
            }}
            onOpenMenuChange={setOpenMenu}
            openMenu={openMenu}
            options={catalog.options}
            selected={option}
          />
        </div>
      ) : (
        <IntentsFromCard
          disabled={isBusy}
          ethereumWallet={ethereumWallet}
          network={network}
          onChangeWallet={onConnectWallet}
          onChooseWallet={() => onOpenPicker("wallet")}
          walletIcon={walletIcon}
          walletName={walletName}
        />
      )}

      {isBridgeOnly && (
        <RAlert role="status" type="info" variant="message">
          <span className={styles.notice}>
            <span>
              {isExternal
                ? "Deposits from an external wallet are unavailable right now."
                : `Other networks are unavailable right now. You can still deposit ${selected?.asset.symbol} from ${selected?.network.name}.`}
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
          </span>
        </RAlert>
      )}

      {isExternal && !option && !isBridgeOnly && (
        <RAlert className={styles.pickNote} type="info" variant="message">
          Pick the coin and the network you&apos;ll send it on, then enter the
          amount to get your deposit address.
        </RAlert>
      )}

      {(!isExternal || option) && (
        <>
          {isExternal ? (
            amountCard
          ) : (
            <RCustomDropdown
              className={styles.tokenDropdown}
              disabled={isBusy}
              isOpen={openMenu === "token"}
              onOpenChange={(isOpen) => setOpenMenu(isOpen ? "token" : null)}
            >
              {amountCard}
              <RDropdownBodyContent
                aria-label="Select token"
                className={styles.tokenMenu}
              >
                <div className={styles.tokenMenuContent} ref={contentRef}>
                  <IntentsTokenMenu
                    deposit={deposit}
                    isTokenPicked={Boolean(option)}
                    onDone={() => setOpenMenu(null)}
                    onPicked={onTokenPicked}
                    onSendExternal={() => onSendExternal()}
                  />
                </div>
              </RDropdownBodyContent>
            </RCustomDropdown>
          )}

          {amountMessage && (
            <RAlert
              className={styles.message}
              role="alert"
              type="error"
              variant="message"
            >
              {amountMessage}
            </RAlert>
          )}
          {isAddressOnly && (
            <RAlert className={styles.message} type="info" variant="message">
              {walletName ?? "Your wallet"} can&apos;t send {symbol} on{" "}
              {network?.name} from here. You&apos;ll get a deposit address to
              pay from any wallet or exchange.
            </RAlert>
          )}

          <RateRow
            destinationSymbol={destinationSymbol}
            isExact={isBridge}
            rate={rate}
            source={option ? option.asset : null}
          >
            {rateNote}
          </RateRow>

          <RAmountInput
            amount={undefined}
            amountText={
              receiveAmount
                ? isBridge
                  ? formatDepositAmount(receiveAmount)
                  : `≈ ${formatEstimatedAmount(receiveAmount)}`
                : null
            }
            balance={
              receiveBalance ? (
                <>
                  <WalletGlyph label="Mavryk balance" size={14} />
                  <span>
                    {formatTokenBalance(receiveBalance)} {destinationSymbol}
                  </span>
                </>
              ) : undefined
            }
            decimals={destination?.decimals ?? 6}
            footer={
              <ArrivalRow
                arrival={`Arrives in ${timeEstimate ?? "seconds to minutes"}`}
                explanation={
                  option
                    ? getHowItWorks({
                        isBridge,
                        sent: amount?.gt(0)
                          ? `${formatDepositAmount(amount)} ${symbol}`
                          : symbol,
                        networkName: option.network.name,
                        settlementSymbol: catalog.settlement?.symbol,
                        destinationSymbol,
                      })
                    : undefined
                }
              />
            }
            label="You get"
            onChange={() => undefined}
            token={{
              symbol: destinationSymbol,
              icon: <MavrykTokenNetworkIcon symbol={destination?.symbol} />,
              subtitle: "Mavryk",
            }}
          />

          {isRefundShown && network && (
            <div className={styles.field} data-field="refund">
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
                  If the deposit can&apos;t complete, your {symbol} is refunded
                  here. Use your own wallet: a refund to an exchange may never
                  reach you.
                </span>
              )}
              {refundInput.trim() && !refundError && (
                <label className={styles.confirm}>
                  <input
                    checked={isRefundConfirmed}
                    disabled={isBusy}
                    onChange={(event) =>
                      setIsRefundConfirmed(event.target.checked)
                    }
                    type="checkbox"
                  />
                  <span>
                    I control this {network.name} address
                    {network.hasChecksum
                      ? "."
                      : ". It has no checksum, so I checked it character by character."}
                  </span>
                </label>
              )}
            </div>
          )}

          {hasPreviewError && previewError && (
            <RAlert role="alert" type="error" variant="message">
              <span className={styles.notice}>
                <span>{previewError}</span>
                <button
                  className={styles.messageLink}
                  onClick={() => void refetchPreview()}
                  type="button"
                >
                  Try again
                </button>
              </span>
            </RAlert>
          )}
          {/* Reviewed with the deposit; here only when the price failed. */}
          {hasPriceProblem && (
            <div className={styles.priceProtection}>
              <span>Price protection</span>
              <IntentsSlippageToggle
                disabled={isBusy}
                isOpen={isSlippageOpen}
                onToggle={() => setIsSlippageOpen((isOpen) => !isOpen)}
                panelId={slippagePanelId}
                slippageBps={slippageBps}
              />
              {isSlippageOpen && (
                <IntentsSlippagePanel
                  disabled={isBusy}
                  id={slippagePanelId}
                  onChange={setSlippageBps}
                  slippageBps={slippageBps}
                />
              )}
            </div>
          )}
          {slippageError && (
            <span className={styles.error} role="alert">
              {slippageError}
            </span>
          )}
          {(reviewError || (!isExternal && ethereumWallet.error)) && (
            <RAlert role="alert" type="error" variant="message">
              {reviewError ?? ethereumWallet.error}
            </RAlert>
          )}

          <RButton
            className={styles.primaryAction}
            disabled={hasRecipient && !needsEvmWallet && !(option && canReview)}
            isLoading={isBusy}
            onClick={handlePrimaryAction}
            size="medium"
            tone="black"
          >
            {primaryLabel}
          </RButton>
        </>
      )}
      <div className={styles.poweredBy}>
        <PoweredBy isBridge={isBridge || (isBridgeOnly && !isExternal)} />
      </div>
    </div>
  );
}
