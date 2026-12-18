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
import { fromAssetSlug } from "~/lib/assets";

// eslint-disable-next-line import/no-named-as-default
import BigNumber from "bignumber.js";
import { BalanceInputWithTotal } from "~/templates/BalanceInput";
import { ESnakeblock } from "~/templates/ESnakeBlock/ESnakeblock";
import { FeesCard } from "../components/FeesCard/FeesCard";
import { ZERO } from "~/lib/utils/numbers";
import {
  deriveQuantityFromPercent,
  exceedsAvailableBalance,
  getDisplayTickSize,
  isPriceAlignedToTickSize,
} from "~/lib/orderbook";
import type { OrderbookTokenMetadata } from "../hooks/useOrderbookTokenMetadata";
import {
  getStatusLabel,
  STATUS_CONFIRMING,
  STATUS_PENDING,
  type StatusFlag,
} from "~/lib/ui/use-status-flag";
import {
  OrderExpiryBlock,
  type OrderExpiryPeriodId,
} from "../components/OrderExpiryBlock/OrderExpiryBlock";

import type { PaymentMode } from "~/providers/WalletProvider/capabilities";
import WalletBalanceIcon from "~/icons/wallet-balance.svg?react";
import { EstimatingFeeLabel } from "./EstimatingFeeLabel";
import styles from "./BuySellForm.module.css";
import { RAlert } from "~/templates/Alert/RAlert";
import { KycRequiredAlert } from "~/templates/Alert/KycRequiredAlert";

type BuySellLimitScreenProps = {
  metadata: OrderbookTokenMetadata;
  tokenAddress: string;
  actionType: OrderType; // buy | sell
  actionCb: () => void;
  continueButtonClassName?: string;
  amount: BigNumber | undefined;
  alignedQuantity: BigNumber | undefined;
  marketTokenPrice: BigNumber;
  total: BigNumber | undefined;
  gasFee?: BigNumber.Value;
  apy: number | null;
  orderbookFee?: BigNumber.Value;
  orderExpiryPeriodId: OrderExpiryPeriodId | null;
  setAmount: React.Dispatch<React.SetStateAction<BigNumber | undefined>>;
  setOrderExpiryPeriodId: (periodId: OrderExpiryPeriodId | null) => void;
  setTotal?: React.Dispatch<React.SetStateAction<BigNumber | undefined>>;
  limitPrice: BigNumber | undefined;
  rawTickSize: BigNumber.Value;
  setLimitPrice: React.Dispatch<React.SetStateAction<BigNumber | undefined>>;
  status: StatusFlag;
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
};

export const BuySellLimitScreen: FC<BuySellLimitScreenProps> = ({
  metadata,
  tokenAddress: token_address,
  actionType,
  actionCb,
  continueButtonClassName,
  amount,
  alignedQuantity,
  total,
  gasFee,
  apy,
  orderbookFee,
  orderExpiryPeriodId,
  limitPrice,
  rawTickSize,
  setAmount,
  setOrderExpiryPeriodId,
  setLimitPrice,
  status,
  isOrderDataLoading = false,
  validationMessage: formValidationMessage,
  failureMessage,
  warningMessage,
  paymentMode,
  gasLabel,
  isEstimatingFee = false,
}) => {
  const { baseTokenSlug: slug } = metadata;

  const {
    baseTokenMetadata: selectedAssetMetadata,
    quoteTokenMetadata: stableCoinMetadata,
    quoteTokenSlug,
  } = metadata;

  // input refs
  const ref1 = useRef<HTMLInputElement>(null);
  const ref2 = useRef<HTMLInputElement>(null);
  const ref3 = useRef<HTMLInputElement>(null);

  const [selectedPercentage, setSelectedPercentage] = useState<number | null>(
    null
  );

  const openConnectWallet = useConnectWallet();
  const { userTokensBalances, isKyced, userAddress } = useUserContext();
  const isDisconnected = !userAddress;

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
    isBuyAction ? "orderbook.buy" : "orderbook.sell",
    paymentMode
  );
  // Why this wallet cannot trade here comes first (fee or form problems are
  // moot then); || not ??, so an empty message hides nothing
  const validationMessage =
    (actionAvailability.isAllowed ? undefined : actionAvailability.reason) ||
    formValidationMessage;
  const displayTickSize = useMemo(
    () => getDisplayTickSize(rawTickSize, stableCoinMetadata.decimals),
    [rawTickSize, stableCoinMetadata.decimals]
  );
  const hasLimitPriceTickError = useMemo(
    () =>
      !isPriceAlignedToTickSize({
        price: limitPrice,
        rawTickSize,
        quoteTokenDecimals: stableCoinMetadata.decimals,
      }),
    [limitPrice, rawTickSize, stableCoinMetadata.decimals]
  );
  const limitPriceTickErrorCaption =
    hasLimitPriceTickError && displayTickSize.gt(0)
      ? `Limit price must be a multiple of ${displayTickSize.toFixed()} ${stableCoinMetadata.symbol}.`
      : undefined;

  // Side-aware balance guard: BUY overspends when total (amount × limit price)
  // exceeds the quote balance; SELL oversells when amount exceeds the token
  // balance. Drives both the input caption and the Continue button.
  const hasBalanceError = useMemo(
    () =>
      exceedsAvailableBalance({
        isBuyAction,
        total,
        amount: alignedQuantity,
        usdBalance,
        tokenBalance,
      }),
    [isBuyAction, total, alignedQuantity, usdBalance, tokenBalance]
  );

  const handleContinueClick = useCallback(() => {
    actionCb();
  }, [actionCb]);

  const handleOutputChange = useCallback(
    (val: BigNumber | undefined) => {
      setSelectedPercentage(null);
      setAmount(val);
    },
    [setAmount]
  );

  const { input1Props, input2Props } = useMemo(() => {
    // The limit price (per token, in the quote token) field.
    const priceProps = {
      amount: limitPrice,
      selectedAssetSlug: quoteTokenSlug,
      selectedAssetMetadata: stableCoinMetadata,
      onChange: setLimitPrice,
      cryptoValue: usdBalance,
      label: "Limit Price",
      errorCaption: limitPriceTickErrorCaption,
    };

    // The order-quantity (base token) field. The balance error lives here since
    // it's what the user adjusts to fix an over-budget buy or over-holding sell.
    const amountProps = {
      amount: amount,
      selectedAssetSlug: slug,
      selectedAssetMetadata: selectedAssetMetadata,
      onChange: handleOutputChange,
      cryptoValue: tokenBalance,
      label: "Amount",
      errorCaption: hasBalanceError
        ? "The amount entered exceeds your available balance."
        : undefined,
    };

    return { input1Props: priceProps, input2Props: amountProps };
  }, [
    amount,
    handleOutputChange,
    hasBalanceError,
    limitPrice,
    limitPriceTickErrorCaption,
    quoteTokenSlug,
    selectedAssetMetadata,
    setLimitPrice,
    slug,
    stableCoinMetadata,
    tokenBalance,
    usdBalance,
  ]);

  const balanceTotal = total;

  const orderSummaryAmount = useMemo(() => total ?? ZERO, [total]);

  // Slider position derived from the current order, so typing in the inputs moves it too
  const sliderPercentage = useMemo(() => {
    const value = isBuyAction ? total : amount;
    const balance = new BigNumber(isBuyAction ? usdBalance : tokenBalance);
    if (!value || !value.isFinite() || balance.lte(0)) return 0;
    return BigNumber.min(value.div(balance).times(100), 100)
      .decimalPlaces(0)
      .toNumber();
  }, [amount, isBuyAction, tokenBalance, total, usdBalance]);

  const isLoading = status === STATUS_PENDING || status === STATUS_CONFIRMING;
  const isBtnDisabled =
    hasBalanceError ||
    hasLimitPriceTickError ||
    !amount ||
    !amount.isFinite() ||
    amount.lte(0) ||
    !limitPrice ||
    !limitPrice.isFinite() ||
    limitPrice.lte(0) ||
    isOrderDataLoading ||
    !isKyced ||
    isLoading ||
    Boolean(validationMessage);
  useEffect(() => {
    if (selectedPercentage == null) return;

    if (isBuyAction) {
      // Spend a % of the quote balance at the current limit price -> token qty.
      setAmount(
        limitPrice
          ? deriveQuantityFromPercent(
              usdBalance,
              selectedPercentage,
              limitPrice
            )
          : undefined
      );
    } else {
      // Sell a % of the token holdings.
      setAmount(
        new BigNumber(tokenBalance)
          .multipliedBy(selectedPercentage)
          .dividedBy(100)
      );
    }
  }, [
    isBuyAction,
    selectedPercentage,
    setAmount,
    tokenBalance,
    usdBalance,
    limitPrice,
  ]);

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
    shouldRenderFooter: false,
  };
  const hiddenInputBlock = <span aria-hidden="true" />;

  return (
    <div className={styles.form}>
      <div className={styles.content}>
        <div className={styles.fieldStack}>
          <BalanceInputWithTotal
            ref={ref1}
            onNext={() => ref2.current?.focus()}
            amountInputDisabled={false}
            additionalBottomRightBlock={hiddenInputBlock}
            {...input1Props}
            errorCaption={isDisconnected ? undefined : input1Props.errorCaption}
            balanceTotal={balanceTotal}
            decimals={selectedAssetMetadata.decimals}
            cryptoDecimals={stableCoinMetadata.decimals}
            {...inputClassNames}
          />

          <BalanceInputWithTotal
            ref={ref2}
            onNext={() => ref3.current?.focus()}
            onPrev={() => ref1.current?.focus()}
            amountInputDisabled={false}
            {...input2Props}
            errorCaption={isDisconnected ? undefined : input2Props.errorCaption}
            balanceTotal={balanceTotal}
            decimals={selectedAssetMetadata.decimals}
            cryptoDecimals={stableCoinMetadata.decimals}
            {...inputClassNames}
            balanceLabel=""
          />

          {/* ------------------------------------------------------------------------------------------- */}
          <div className={styles.fieldStack}>
            <div className={styles.snakeWrapper}>
              <ESnakeblock
                selectedOption={sliderPercentage}
                setSelectedOption={setSelectedPercentage}
                variant="neutral"
              />
            </div>

            <BalanceInputWithTotal
              ref={ref3}
              onPrev={() => ref2.current?.focus()}
              amountInputDisabled
              amount={balanceTotal}
              label="Total"
              selectedAssetSlug={quoteTokenSlug}
              selectedAssetMetadata={stableCoinMetadata}
              balanceTotal={balanceTotal}
              decimals={selectedAssetMetadata.decimals}
              cryptoDecimals={stableCoinMetadata.decimals}
              cryptoValue={usdBalance}
              {...inputClassNames}
              shouldRenderFooter
            />
          </div>

          <OrderExpiryBlock
            selectedPeriodId={orderExpiryPeriodId}
            setSelectedPeriodId={setOrderExpiryPeriodId}
          />

          <FeesCard
            className={styles.summaryCard}
            gasFee={gasFee}
            gasLabel={gasLabel}
            orderbookFee={orderbookFee}
            pricePerShare={limitPrice}
            isLimitOrder
            totalAmount={orderSummaryAmount}
            annualYield={actionType === BUY ? (apy ?? undefined) : undefined}
          />
        </div>
      </div>

      {!isDisconnected && !isKyced && (
        <div className={styles.alertBlock}>
          <KycRequiredAlert />
        </div>
      )}

      {!isDisconnected && validationMessage && (
        <div className={styles.alertBlock}>
          <RAlert type="error" header="Order Cannot Be Submitted">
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
          disabled={!isDisconnected && (isBtnDisabled || isEstimatingFee)}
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
