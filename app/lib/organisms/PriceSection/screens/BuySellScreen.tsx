import {
  FC,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import clsx from "clsx";

import { Button } from "~/lib/atoms/Button";

// icons
import { BUY, OrderType } from "../consts";
import { useUserContext } from "~/providers/UserProvider/user.provider";
import { useConnectWallet } from "~/templates/ConnectWalletModal/connectWalletModal.context";
import { useActionAvailability } from "~/providers/WalletProvider/useActionAvailability";
import type {
  PaymentMode,
  WalletAction,
} from "~/providers/WalletProvider/capabilities";
import { fromAssetSlug } from "~/lib/assets";

// eslint-disable-next-line import/no-named-as-default
import BigNumber from "bignumber.js";
import { BalanceInputWithTotal } from "~/templates/BalanceInput";
import { safeDivByPrice } from "~/lib/orderbook";
import { FeesCard } from "../components/FeesCard/FeesCard";
import { ESnakeblock } from "~/templates/ESnakeBlock/ESnakeblock";
import { ZERO } from "~/lib/utils/numbers";
import Money from "~/lib/atoms/Money";
import type { OrderbookTokenMetadata } from "../hooks/useOrderbookTokenMetadata";
import {
  getStatusLabel,
  STATUS_CONFIRMING,
  STATUS_PENDING,
  type StatusFlag,
} from "~/lib/ui/use-status-flag";

import WalletBalanceIcon from "~/icons/wallet-balance.svg?react";
import { EstimatingFeeLabel } from "./EstimatingFeeLabel";
import styles from "./BuySellForm.module.css";
import { RAlert } from "~/templates/Alert/RAlert";
import { KycRequiredAlert } from "~/templates/Alert/KycRequiredAlert";

type BuySellScreenProps = {
  metadata: OrderbookTokenMetadata;
  tokenAddress: string;
  actionType: OrderType; // buy | sell
  actionCb: () => void;
  continueButtonClassName?: string;
  amount: BigNumber | undefined;
  total: BigNumber | undefined;
  gasFee?: BigNumber.Value;
  apy: number | null;
  orderbookFee?: BigNumber.Value;
  tokenPrice: BigNumber;
  setAmount: React.Dispatch<React.SetStateAction<BigNumber | undefined>>;
  setTotal?: React.Dispatch<React.SetStateAction<BigNumber | undefined>>;
  status: StatusFlag;
  hasQuoteError?: boolean;
  isOrderDataLoading?: boolean;
  validationMessage?: ReactNode;
  /** The last attempt failed: shown, but the order can be submitted again */
  failureMessage?: ReactNode;
  /** Good to know; blocks nothing */
  warningMessage?: ReactNode;
  /** How gas is paid, for what the wallet may do; defaults to MVRK */
  paymentMode?: PaymentMode;
  /** Gas Credits: shown instead of a fee in MVRK */
  gasLabel?: string;
  /** The network fee is being estimated: the button waits with a loader */
  isEstimatingFee?: boolean;
  /** Capability checked for the main action; defaults to orderbook buy/sell */
  capabilityAction?: WalletAction;
  marketAmounts?: { quantity: BigNumber; consideration: BigNumber };
  primaryPurchase?: {
    receiveAmount: BigNumber | undefined;
    onReceiveChange: (amount: BigNumber | undefined) => void;
    isEligible: boolean;
    includedFee: BigNumber;
  };
};

export const BuySellScreen: FC<BuySellScreenProps> = ({
  metadata,
  tokenAddress: token_address,
  actionType,
  actionCb,
  continueButtonClassName,
  amount,
  gasFee,
  apy,
  orderbookFee,
  tokenPrice,
  setAmount,
  status,
  hasQuoteError = false,
  isOrderDataLoading = false,
  validationMessage: formValidationMessage,
  failureMessage,
  warningMessage,
  paymentMode,
  gasLabel,
  isEstimatingFee = false,
  capabilityAction,
  primaryPurchase,
  marketAmounts,
}) => {
  const { baseTokenSlug: slug } = metadata;
  const {
    baseTokenMetadata: selectedAssetMetadata,
    quoteTokenMetadata: stableCoinMetadata,
    quoteTokenSlug,
  } = metadata;

  const [selectedPercentage, setSelectedPercentage] = useState<number | null>(
    null
  );

  const openConnectWallet = useConnectWallet();
  const { userTokensBalances, isKyced, userAddress } = useUserContext();
  const isDisconnected = !userAddress;
  const canPurchase = primaryPurchase?.isEligible ?? isKyced;

  // input refs
  const ref1 = useRef<HTMLInputElement>(null);
  const ref2 = useRef<HTMLInputElement>(null);

  // Read the balance of the orderbook's actual quote token, not a hardcoded
  // stablecoin — otherwise markets quoting a different USDT report a $0 balance
  // and the Continue button is wrongly disabled.
  const quoteTokenAddress = useMemo(
    () => fromAssetSlug(quoteTokenSlug)[0],
    [quoteTokenSlug]
  );

  const usdBalance = useMemo(
    () =>
      userTokensBalances[quoteTokenSlug] ??
      userTokensBalances[quoteTokenAddress] ??
      ZERO,
    [quoteTokenAddress, quoteTokenSlug, userTokensBalances]
  );

  const tokenBalance = useMemo(
    () => userTokensBalances[slug] ?? userTokensBalances[token_address] ?? ZERO,
    [slug, token_address, userTokensBalances]
  );

  const isBuyAction = actionType === BUY;
  const actionAvailability = useActionAvailability(
    capabilityAction ?? (isBuyAction ? "orderbook.buy" : "orderbook.sell"),
    paymentMode
  );
  // Why this wallet cannot trade here comes first (fee or form problems are
  // moot then); || not ??, so an empty message hides nothing
  const validationMessage =
    (actionAvailability.isAllowed ? undefined : actionAvailability.reason) ||
    formValidationMessage;
  const hasTotalError = isBuyAction
    ? amount
      ? amount.gt(usdBalance)
      : false
    : Boolean(marketAmounts?.quantity.gt(tokenBalance));

  const handleContinueClick = useCallback(() => {
    actionCb();
  }, [actionCb]);

  const handleOutputChange = useCallback(
    (val: BigNumber | undefined) => {
      if (primaryPurchase) {
        primaryPurchase.onReceiveChange(val);
        return;
      }
      if (isBuyAction) setAmount(val?.times(tokenPrice) ?? new BigNumber(0));
      else setAmount(safeDivByPrice(val, tokenPrice) ?? new BigNumber(0));
    },
    [isBuyAction, primaryPurchase, setAmount, tokenPrice]
  );

  const input1Props = useMemo(
    () =>
      isBuyAction
        ? {
            amount,
            selectedAssetSlug: quoteTokenSlug,
            selectedAssetMetadata: stableCoinMetadata,
          }
        : {
            amount,
            selectedAssetSlug: slug,
            selectedAssetMetadata: selectedAssetMetadata,
          },
    [
      amount,
      isBuyAction,
      quoteTokenSlug,
      selectedAssetMetadata,
      slug,
      stableCoinMetadata,
    ]
  );

  const input2Props = useMemo(
    () =>
      isBuyAction
        ? {
            amount: primaryPurchase
              ? primaryPurchase.receiveAmount
              : marketAmounts?.quantity, // Canonical aligned Market quantity
            selectedAssetSlug: slug,
            selectedAssetMetadata: selectedAssetMetadata,
          }
        : {
            amount: marketAmounts?.consideration, // Canonical Market proceeds
            selectedAssetSlug: quoteTokenSlug,
            selectedAssetMetadata: stableCoinMetadata,
          },
    [
      isBuyAction,
      quoteTokenSlug,
      selectedAssetMetadata,
      slug,
      stableCoinMetadata,
      primaryPurchase,
      marketAmounts,
    ]
  );

  const balanceTotal = useMemo(
    () =>
      isBuyAction
        ? amount
          ? input1Props.amount
          : new BigNumber(0)
        : amount
          ? input2Props.amount
          : new BigNumber(0),
    [amount, input1Props.amount, input2Props.amount, isBuyAction]
  );

  const hasInvalidMarketPrice = !tokenPrice.isFinite() || tokenPrice.lte(0);
  const hasInvalidAmount = !amount || !amount.isFinite() || amount.lte(0);
  const isLoading = status === STATUS_PENDING || status === STATUS_CONFIRMING;
  const isBtnDisabled =
    hasTotalError ||
    hasInvalidAmount ||
    hasInvalidMarketPrice ||
    isOrderDataLoading ||
    !canPurchase ||
    isLoading;
  const isContinueDisabled = isBtnDisabled || Boolean(validationMessage);

  useEffect(() => {
    if (selectedPercentage != null) {
      const percentage = new BigNumber(selectedPercentage);
      const newAmount = new BigNumber(isBuyAction ? usdBalance : tokenBalance)
        .multipliedBy(percentage)
        .dividedBy(100);
      setAmount(newAmount);
    }
  }, [isBuyAction, selectedPercentage, setAmount, tokenBalance, usdBalance]);

  // Slider position derived from the current amount, so typing in the inputs moves it too
  const sliderPercentage = useMemo(() => {
    const balance = new BigNumber(isBuyAction ? usdBalance : tokenBalance);
    if (!amount || !amount.isFinite() || balance.lte(0)) return 0;
    return BigNumber.min(amount.div(balance).times(100), 100)
      .decimalPlaces(0)
      .toNumber();
  }, [amount, isBuyAction, tokenBalance, usdBalance]);

  const orderSummaryAmount = useMemo(
    () => (primaryPurchase ? amount : marketAmounts?.consideration) ?? ZERO,
    [amount, primaryPurchase, marketAmounts]
  );

  const inputClassNames = {
    amountInputClassName: styles.amountInput,
    amountInputContainerClassName: styles.amountInputContainer,
    assetViewClassName: styles.assetPill,
    balanceClassName: styles.balanceText,
    balanceIcon: (
      <WalletBalanceIcon
        aria-label="Balance"
        className={styles.balanceIcon}
        height={16}
        width={16}
      />
    ),
    bodyClassName: styles.balanceBody,
    bottomLeftClassName: styles.bottomValue,
    bottomRightClassName: styles.bottomValue,
    className: styles.balanceInput,
    footerClassName: styles.balanceFooter,
    headerClassName: styles.balanceHeader,
    sectionClassName: styles.balanceCard,
  };

  const pricePerShare = (
    <span className={clsx(styles.bottomNote)}>
      est.{" "}
      <span className={styles.rwaBottomNote}>
        $<Money>{tokenPrice}</Money>
      </span>{" "}
      per share
    </span>
  );
  const marketUsdtBottomValue = amount ? (
    <span className={styles.bottomNote}>
      $<Money fiat>{balanceTotal ?? ZERO}</Money>
    </span>
  ) : undefined;

  return (
    <div className={styles.form}>
      <div className={styles.content}>
        <div className={styles.fieldStack}>
          <BalanceInputWithTotal
            ref={ref1}
            onNext={() => ref2.current?.focus()}
            onChange={(data) => {
              setSelectedPercentage(null);
              setAmount(data);
            }}
            amountInputDisabled={false}
            errorCaption={
              !isDisconnected && hasTotalError
                ? "The amount entered exceeds your available balance."
                : undefined
            }
            {...input1Props}
            balanceTotal={balanceTotal}
            decimals={stableCoinMetadata.decimals}
            cryptoValue={new BigNumber(isBuyAction ? usdBalance : tokenBalance)}
            additionalBottomRightBlock={
              isBuyAction ? marketUsdtBottomValue : pricePerShare
            }
            cryptoDecimals={
              isBuyAction
                ? stableCoinMetadata.decimals
                : selectedAssetMetadata.decimals
            }
            {...inputClassNames}
            label="Pay with"
          />

          <BalanceInputWithTotal
            ref={ref2}
            onPrev={() => ref1.current?.focus()}
            onChange={(data) => {
              setSelectedPercentage(null);
              handleOutputChange(data);
            }}
            amountInputDisabled={false}
            additionalBottomRightBlock={
              isBuyAction ? pricePerShare : marketUsdtBottomValue
            }
            {...input2Props}
            label="Receive"
            balanceTotal={balanceTotal}
            decimals={stableCoinMetadata.decimals}
            cryptoValue={new BigNumber(isBuyAction ? tokenBalance : usdBalance)}
            cryptoDecimals={
              !isBuyAction
                ? stableCoinMetadata.decimals
                : selectedAssetMetadata.decimals
            }
            {...inputClassNames}
          />

          <div className={styles.snakeWrapper}>
            <ESnakeblock
              selectedOption={sliderPercentage}
              setSelectedOption={setSelectedPercentage}
              variant="neutral"
            />
          </div>

          <FeesCard
            className={styles.summaryCard}
            gasFee={gasFee}
            gasLabel={gasLabel}
            orderbookFee={orderbookFee}
            includedPurchaseFee={primaryPurchase?.includedFee}
            pricePerShare={tokenPrice}
            totalAmount={orderSummaryAmount}
            annualYield={actionType === BUY ? (apy ?? undefined) : undefined}
          />
        </div>
      </div>

      {!isDisconnected && !canPurchase && (
        <div className={styles.alertBlock}>
          <KycRequiredAlert />
        </div>
      )}

      {!isDisconnected && hasQuoteError && (
        <div className={styles.alertBlock}>
          <RAlert type="error" header="Low Quote Detected">
            The current quote is too low to complete the operation. This may
            happen due to price fluctuations. Please adjust the slippage
            percentage in your settings to ensure a successful transaction.
          </RAlert>
        </div>
      )}

      {!isDisconnected && validationMessage && (
        <div className={styles.alertBlock}>
          <RAlert
            type="error"
            header={
              primaryPurchase
                ? "Purchase Unavailable"
                : "Order Cannot Be Submitted"
            }
          >
            {validationMessage}
          </RAlert>
        </div>
      )}

      {!isDisconnected && !validationMessage && failureMessage && (
        <div className={styles.alertBlock}>
          <RAlert type="error" header="Order Was Not Placed">
            {failureMessage}
          </RAlert>
        </div>
      )}

      {!isDisconnected &&
        !validationMessage &&
        !failureMessage &&
        warningMessage && (
          <div className={styles.alertBlock}>
            <RAlert type="warning" header="Low Gas Credits">
              {warningMessage}
            </RAlert>
          </div>
        )}

      {/* Mobile ticket: sticks to the bottom while the form scrolls */}
      <div className={styles.submitBar}>
        <Button
          className={clsx(
            styles.submitButton,
            isDisconnected
              ? styles.connectSubmitButton
              : isBuyAction
                ? styles.buySubmitButton
                : styles.sellSubmitButton,
            continueButtonClassName
          )}
          onClick={
            isDisconnected ? () => openConnectWallet() : handleContinueClick
          }
          disabled={!isDisconnected && (isContinueDisabled || isEstimatingFee)}
          isLoading={!isDisconnected && isLoading}
          size="custom"
          textVariant="caption"
          variant="custom"
        >
          {isDisconnected ? (
            "Connect Wallet"
          ) : isEstimatingFee && !isLoading ? (
            <EstimatingFeeLabel />
          ) : (
            getStatusLabel(status, isBuyAction ? "Buy" : "Sell")
          )}
        </Button>
      </div>
    </div>
  );
};
