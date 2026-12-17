import {
  FC,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import {
  formatMvrk,
  summarizeNativeCost,
} from "~/services/direct/nativeBudget";

//screens
import { BuySellScreen } from "../screens/BuySellScreen";

// components
import { TabType } from "~/lib/atoms/Tab";

//consts & types
import type { AssetType } from "~/lib/apis/rwa/assets/assets.types";
import type { OrderbookExecutionConfig } from "~/lib/orderbook/orderbookConfig.types";
import { fromAssetSlug } from "~/lib/assets";
import {
  matchesOrderbookDepth,
  normalizeTick,
} from "~/lib/orderbook/orderbookConfig";
import { BUY, OrderType, SELL } from "../consts";
import {
  RHoverSwitch,
  type RHoverSwitchOption,
} from "~/lib/molecules/RHoverSwitch/RHoverSwitch";

import {
  ContractActionToastProps,
  useContractAction,
} from "~/contracts/hooks/useContractAction";
import type { ContractActionSuccessMetadata } from "~/contracts/actions.type";
// eslint-disable-next-line import/no-named-as-default
import BigNumber from "bignumber.js";
import { pickStatusFromMultiple } from "~/lib/ui/use-status-flag";

import { MAX_ORDERBOOK_DEPTH_LIMIT, useOrderbookDepth } from "~/lib/apis/rwa";
import { BuySellLimitScreen } from "../screens/BuySellLimitScreen";
import {
  orderbookBuy,
  orderbookBuyEstimation,
  orderbookSell,
  orderbookSellEstimation,
} from "~/contracts/orderbook.contract";

import styles from "./popups.module.css";
import {
  atomsToTokens,
  priceToAtoms,
  tokensToAtoms,
} from "~/lib/utils/formaters";
import {
  getBestLimitAskFromOrderbookDepth,
  getBestLimitBidFromOrderbookDepth,
  getBestPricesFromOrderbookDepth,
  getMarketOrderAmounts,
  alignQuantityAtomsToTick,
  getQuoteValueAtomsForOrder,
  isPriceAlignedToTickSize,
  resolveMarketPrice,
} from "~/lib/orderbook";
import { MILLION, ZERO } from "~/lib/utils/numbers";
import { useWalletContext } from "~/providers/WalletProvider/wallet.provider";
import { useUserContext } from "~/providers/UserProvider/user.provider";
import clsx from "clsx";
import {
  useOrderbookTokenMetadata,
  type OrderbookTokenMetadata,
} from "../hooks/useOrderbookTokenMetadata";
import CustomPopup from "~/lib/organisms/CustomPopup/CustomPopup";
import { OrderBookTable } from "~/lib/organisms/OrderBookPopup/OrderBookTable";
import { RIcon } from "~/lib/atoms/RIcon/RIcon";
import { RText } from "~/lib/atoms/RTypography/RText";
import {
  getOrderExpiryTimestamp,
  type OrderExpiryPeriodId,
} from "../components/OrderExpiryBlock/OrderExpiryBlock";
import { TradeConfirmationPopup } from "../components/TradeConfirmationPopup";
import {
  GasStationMessage,
  LowCreditsMessage,
} from "../components/GasStationMessage";
import { getOrderGasLabel } from "~/lib/credits/credits.utils";
import { useCredits } from "~/lib/credits/useCredits";
import { getRelayNoticeForCode } from "~/lib/relay/relayFailure";
import { AddGasCredits } from "~/templates/AddCreditsModal/AddGasCredits";
import { useGasPayment } from "~/providers/GasPaymentProvider/GasPaymentProvider";
import { useOrderbookExecution } from "~/hooks/useOrderbookExecution";
import { TOASTER_UPDATE_DATA_AFTER_ACTION_DATA } from "~/providers/ToasterProvider/toaster.provider.const";
import * as gtag from "app/utils/gtags.client";

type MarketOrderMode = "market" | "limit";

type NetworkFeeState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ready"; costMumav: BigNumber; balanceMumav?: BigNumber }
  // The node cannot even simulate an operation from an empty account, so a
  // failed estimate with no MVRK means "fund the wallet", not "try again"
  | { status: "error"; balanceMumav?: BigNumber };

const MARKET_ORDER_MODE_OPTIONS = [
  { id: "market", label: "Market" },
  { id: "limit", label: "Limit" },
] as const satisfies readonly [
  RHoverSwitchOption<MarketOrderMode>,
  RHoverSwitchOption<MarketOrderMode>,
];

type BuySellContentProps = {
  asset: AssetType;
  orderbookConfig: OrderbookExecutionConfig;
  configError?: string;
  onRetryConfig: () => void;
  isOrderBookOpen: boolean;
  orderBookContainer?: HTMLElement | null;
  /** Mobile Order Book sheet: shown under the book (Buy / Sell) */
  orderBookFooter?: React.ReactNode;
  onSuccessfulTransaction?: (metadata: ContractActionSuccessMetadata) => void;
  onOrderBookVisibilityChange?: (isVisible: boolean) => void;
  orderType: OrderType;
  setIsOrderBookOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setOrderType: React.Dispatch<React.SetStateAction<OrderType>>;
};

export const BuySellContent: FC<BuySellContentProps> = (props) => {
  const metadata = useOrderbookTokenMetadata(
    props.asset,
    props.orderbookConfig
  );
  if (!metadata.isMetadataLoaded) {
    return (
      <div role="status">
        Trading unavailable: token metadata does not match the selected
        orderbook.
      </div>
    );
  }
  return <BuySellForm {...props} metadata={metadata} />;
};

const BuySellForm: FC<
  BuySellContentProps & { metadata: OrderbookTokenMetadata }
> = ({
  metadata,
  asset,
  orderbookConfig,
  configError,
  onRetryConfig,
  isOrderBookOpen,
  orderBookContainer,
  orderBookFooter,
  onSuccessfulTransaction,
  onOrderBookVisibilityChange,
  orderType,
  setIsOrderBookOpen,
  setOrderType,
}) => {
  const { getToolkit, identity } = useWalletContext();
  const { hasOrders, userTokensBalances } = useUserContext();
  // Only MVRK needs a network fee estimate and an MVRK balance
  const isPaidInMvrk = useGasPayment().method === "mvrk";

  // A new toolkit whenever the connected wallet changes
  const walletEpoch = identity?.epoch;
  const mavrykToolkit = useMemo(
    () => (walletEpoch === undefined ? undefined : (getToolkit() ?? undefined)),
    [getToolkit, walletEpoch]
  );

  const {
    error: depthError,
    loading: isOrderbookDepthLoading,
    orderbookDepth: fetchedDepth,
  } = useOrderbookDepth({
    enabled: true,
    limit: MAX_ORDERBOOK_DEPTH_LIMIT,
    tokenAddress: asset.address,
  });
  // MArket Type
  const [marketType, setMarkettype] = useState<MarketOrderMode>("market");
  const isMarketTypeMarket = marketType === "market";

  const [orderExpiryPeriodId, setOrderExpiryPeriodId] =
    useState<OrderExpiryPeriodId | null>(null);
  const [isTradeConfirmationOpen, setIsTradeConfirmationOpen] = useState(false);

  const [activetabId, setAvtiveTabId] = useState<OrderType>(orderType);
  const orderbookFee =
    activetabId === BUY
      ? asset.orderbook?.buy_order_fee
      : asset.orderbook?.sell_order_fee;

  // Network fee estimation state ------------------------------------------
  // costMumav: fees of every operation (reveal included) + storage burn.
  // balanceMumav: read for email wallets, which show no fee review of their
  // own; Mavryk Wallet reviews fees in the extension.
  const [networkFee, setNetworkFee] = useState<NetworkFeeState>({
    status: "idle",
  });
  const networkFeeRef = useRef(networkFee);
  networkFeeRef.current = networkFee;
  // Unavailable is shown as "-", never as a zero fee
  const gasFee =
    networkFee.status === "ready"
      ? networkFee.costMumav.dividedBy(MILLION)
      : networkFee.status === "error"
        ? undefined
        : ZERO;

  // --------------------------------------------

  // --- input state
  const [amountB, setAmountB] = useState<BigNumber | undefined>();
  const [total, setTotal] = useState<BigNumber | undefined>();

  // for limit market and handling input values
  const [limitPrice, setLimitPrice] = useState<BigNumber | undefined>();

  const {
    baseTokenSlug: slug,
    isMetadataLoaded,
    baseTokenDecimals,
    baseTokenMetadata: selectedAssetMetadata,
    quoteTokenDecimals,
    quoteTokenMetadata: quoteAssetmetadata,
  } = metadata;
  const orderbookDepth = matchesOrderbookDepth(
    fetchedDepth,
    orderbookConfig,
    quoteTokenDecimals
  )
    ? fetchedDepth
    : null;
  const rawTickSize = orderbookConfig.tickSize;
  const quantityTickSize = orderbookConfig.quantityTickSize;
  const { currencyKey, quoteTokenAddress, quoteTokenId, rwaTokenId } =
    orderbookConfig;
  const hasLimitPriceTickError = useMemo(
    () =>
      !isMarketTypeMarket &&
      !isPriceAlignedToTickSize({
        price: limitPrice,
        rawTickSize,
        quoteTokenDecimals,
      }),
    [isMarketTypeMarket, limitPrice, quoteTokenDecimals, rawTickSize]
  );

  const bestLimitAskAtoms = useMemo(
    () => getBestLimitAskFromOrderbookDepth(orderbookDepth, quoteTokenDecimals),
    [orderbookDepth, quoteTokenDecimals]
  );
  const bestLimitBidAtoms = useMemo(
    () => getBestLimitBidFromOrderbookDepth(orderbookDepth, quoteTokenDecimals),
    [orderbookDepth, quoteTokenDecimals]
  );

  // Display price may fall back to the opposite side for a generic current
  // quote, but placement prices below are strict side-specific values.
  const displayTokenPrice = useMemo(() => {
    const { lowestSellPrice, highestBuyPrice } =
      getBestPricesFromOrderbookDepth(orderbookDepth, quoteTokenDecimals);

    return resolveMarketPrice(
      orderType === BUY,
      lowestSellPrice,
      highestBuyPrice,
      quoteTokenDecimals
    );
  }, [orderType, orderbookDepth, quoteTokenDecimals]);
  const marketBuyTokenPrice = useMemo(
    () =>
      bestLimitAskAtoms
        ? atomsToTokens(bestLimitAskAtoms, quoteTokenDecimals)
        : ZERO,
    [bestLimitAskAtoms, quoteTokenDecimals]
  );
  const marketSellTokenPrice = useMemo(
    () =>
      bestLimitBidAtoms
        ? atomsToTokens(bestLimitBidAtoms, quoteTokenDecimals)
        : ZERO,
    [bestLimitBidAtoms, quoteTokenDecimals]
  );
  const tokenPrice = useMemo(() => {
    if (!isMarketTypeMarket) return displayTokenPrice;

    return orderType === BUY ? marketBuyTokenPrice : marketSellTokenPrice;
  }, [
    displayTokenPrice,
    isMarketTypeMarket,
    marketBuyTokenPrice,
    marketSellTokenPrice,
    orderType,
  ]);

  const handleTabClick = useCallback(
    (id: OrderType) => {
      setAvtiveTabId(id);
      setOrderType(id);
    },
    [setOrderType]
  );

  const tabs: TabType<OrderType>[] = useMemo(
    () => [
      {
        id: BUY,
        label: "Buy",
        handleClick: handleTabClick,
      },
      {
        id: SELL,
        label: "Sell",
        handleClick: handleTabClick,
      },
    ],
    [handleTabClick]
  );

  const handleMarketChange = useCallback(
    (type: MarketOrderMode) => {
      setMarkettype(type);
    },
    [setMarkettype]
  );

  const isOrderDataLoading = isMarketTypeMarket && isOrderbookDepthLoading;

  useEffect(() => {
    setAvtiveTabId(orderType);
  }, [orderType]);

  // reset values when switching tabs
  useLayoutEffect(() => {
    setAmountB(undefined);
    setLimitPrice(undefined);
  }, [activetabId, marketType]);

  const limitPriceAtoms = useMemo(
    () =>
      limitPrice
        ? priceToAtoms(limitPrice, quoteTokenDecimals, BigNumber.ROUND_DOWN)
        : ZERO,
    [limitPrice, quoteTokenDecimals]
  );
  const orderAmounts = useMemo(() => {
    if (!amountB) return undefined;
    const priceAtoms = isMarketTypeMarket
      ? orderType === BUY
        ? bestLimitAskAtoms
        : bestLimitBidAtoms
      : limitPriceAtoms;
    if (!priceAtoms) return undefined;
    try {
      if (!isMarketTypeMarket) {
        const quantityAtoms = alignQuantityAtomsToTick(
          tokensToAtoms(amountB, baseTokenDecimals, BigNumber.ROUND_DOWN),
          quantityTickSize
        );
        const considerationAtoms = getQuoteValueAtomsForOrder({
          tokenAmountAtoms: quantityAtoms,
          pricePerTokenAtoms: limitPriceAtoms,
          baseTokenDecimals,
          roundingMode:
            orderType === BUY ? BigNumber.ROUND_UP : BigNumber.ROUND_DOWN,
        });
        return {
          quantityAtoms,
          quantity: atomsToTokens(quantityAtoms, baseTokenDecimals),
          consideration: atomsToTokens(considerationAtoms, quoteTokenDecimals),
          error: undefined,
        };
      }
      return {
        ...getMarketOrderAmounts({
          isBuyOrder: orderType === BUY,
          amount: amountB,
          quantityTickSize,
          baseTokenDecimals,
          quoteTokenDecimals,
          pricePerTokenAtoms: priceAtoms,
        }),
        error: undefined,
      };
    } catch (error) {
      return {
        quantityAtoms: ZERO,
        quantity: ZERO,
        consideration: ZERO,
        error:
          error instanceof Error ? error.message : "Invalid order quantity.",
      };
    }
  }, [
    isMarketTypeMarket,
    amountB,
    orderType,
    bestLimitAskAtoms,
    bestLimitBidAtoms,
    quantityTickSize,
    limitPriceAtoms,
    baseTokenDecimals,
    quoteTokenDecimals,
  ]);
  const quantityAtoms = orderAmounts?.quantityAtoms ?? ZERO;

  useEffect(() => {
    setTotal(orderAmounts?.consideration);
  }, [orderAmounts]);

  const orderExpiry = useMemo(
    () =>
      !isMarketTypeMarket && orderExpiryPeriodId
        ? getOrderExpiryTimestamp(orderExpiryPeriodId)
        : null,
    [isMarketTypeMarket, orderExpiryPeriodId]
  );
  const commonOrderProps = useMemo(
    () => ({
      orderbookContractAddress: orderbookConfig?.address ?? "",
      currency: currencyKey,
      orderExpiry,
      baseTokenDecimals,
      tickSizeAtoms: rawTickSize || undefined,
      quantityTickSizeAtoms: quantityTickSize,
    }),
    [
      baseTokenDecimals,
      currencyKey,
      orderExpiry,
      orderbookConfig?.address,
      rawTickSize,
      quantityTickSize,
    ]
  );

  // Orderbook limit buy | sell with custom user price
  const limitBuyProps = useMemo(
    () => ({
      ...commonOrderProps,
      quoteTokenAddress,
      quoteTokenId,
      rwaTokenAmount: quantityAtoms.toFixed(0),
      pricePerRwaToken: limitPriceAtoms.toFixed(0),
      minRwaTokenAmount: orderbookConfig?.minBuyOrderAmount,
      minQuoteValue: orderbookConfig?.minBuyOrderValue,
      isMarketOrder: false,
    }),
    [
      commonOrderProps,
      quantityAtoms,
      limitPriceAtoms,
      orderbookConfig?.minBuyOrderAmount,
      orderbookConfig?.minBuyOrderValue,
      quoteTokenAddress,
      quoteTokenId,
    ]
  );

  const limitSellProps = useMemo(() => {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { quoteTokenAddress, quoteTokenId, ...restBuyprops } = limitBuyProps;

    return {
      ...restBuyprops,
      rwaTokenId,
      rwaTokenAddress: asset.address,
      minRwaTokenAmount: orderbookConfig?.minSellOrderAmount,
      minQuoteValue: orderbookConfig?.minSellOrderValue,
    };
  }, [
    asset.address,
    limitBuyProps,
    orderbookConfig?.minSellOrderAmount,
    orderbookConfig?.minSellOrderValue,
    rwaTokenId,
  ]);

  // Orderbook market with dynamic price
  const marketBuyProps = useMemo(() => {
    return {
      ...commonOrderProps,
      quoteTokenAddress,
      quoteTokenId,
      rwaTokenAmount: quantityAtoms.toFixed(0),
      pricePerRwaToken: bestLimitAskAtoms?.toFixed(0) ?? "0",
      minRwaTokenAmount: orderbookConfig?.minBuyOrderAmount,
      minQuoteValue: orderbookConfig?.minBuyOrderValue,
      isMarketOrder: true,
    };
  }, [
    bestLimitAskAtoms,
    commonOrderProps,
    quantityAtoms,
    orderbookConfig?.minBuyOrderAmount,
    orderbookConfig?.minBuyOrderValue,
    quoteTokenAddress,
    quoteTokenId,
  ]);

  const marketSellProps = useMemo(() => {
    return {
      ...commonOrderProps,
      rwaTokenAmount: quantityAtoms.toFixed(0),
      pricePerRwaToken: bestLimitBidAtoms?.toFixed(0) ?? "0",
      minRwaTokenAmount: orderbookConfig?.minSellOrderAmount,
      minQuoteValue: orderbookConfig?.minSellOrderValue,
      rwaTokenId,
      rwaTokenAddress: asset.address,
      isMarketOrder: true,
    };
  }, [
    bestLimitBidAtoms,
    commonOrderProps,
    asset.address,
    quantityAtoms,
    orderbookConfig?.minSellOrderAmount,
    orderbookConfig?.minSellOrderValue,
    rwaTokenId,
  ]);

  const marketConfigValidationMessage = useMemo(() => {
    if (configError) return configError;
    if (normalizeTick(quantityTickSize) === null)
      return "Selected market is missing valid quantity-tick configuration.";
    if (fetchedDepth && !orderbookDepth)
      return "Orderbook depth does not match the selected token pair.";
    if (isMarketTypeMarket && depthError)
      return "Orderbook depth is unavailable.";
    if (!isMetadataLoaded)
      return "Token metadata does not match the selected orderbook.";
    if (!orderbookConfig?.address) {
      return "Selected market is missing orderbook configuration.";
    }

    if (!quoteTokenAddress) {
      return "Selected market is missing quote-token address.";
    }

    if (quoteTokenId === "") {
      return "Selected market is missing quote-token ID.";
    }

    if (rwaTokenId === "") {
      return "Selected market is missing RWA token ID.";
    }

    if (!currencyKey) {
      return "Selected market is missing currency key.";
    }

    if (!Number.isInteger(baseTokenDecimals) || baseTokenDecimals < 0) {
      return "Selected market is missing base-token decimals.";
    }

    if (!Number.isInteger(quoteTokenDecimals) || quoteTokenDecimals < 0) {
      return "Selected market is missing quote-token decimals.";
    }

    if (new BigNumber(rawTickSize).lte(0)) {
      return "Selected market is missing tick-size configuration.";
    }

    return undefined;
  }, [
    configError,
    quantityTickSize,
    fetchedDepth,
    orderbookDepth,
    isMarketTypeMarket,
    depthError,
    isMetadataLoaded,
    baseTokenDecimals,
    currencyKey,
    orderbookConfig?.address,
    quoteTokenDecimals,
    quoteTokenAddress,
    quoteTokenId,
    rawTickSize,
    rwaTokenId,
  ]);

  const liquidityValidationMessage = useMemo(() => {
    if (!isMarketTypeMarket) return undefined;

    if (orderType === BUY && !bestLimitAskAtoms) {
      return "No sell liquidity is available for a market buy.";
    }

    if (orderType === SELL && !bestLimitBidAtoms) {
      return "No buy liquidity is available for a market sell.";
    }

    return undefined;
  }, [bestLimitAskAtoms, bestLimitBidAtoms, isMarketTypeMarket, orderType]);

  const minOrderValidationMessage = useMemo(() => {
    const amountAtoms = quantityAtoms;
    const priceAtoms = isMarketTypeMarket
      ? orderType === BUY
        ? (bestLimitAskAtoms ?? ZERO)
        : (bestLimitBidAtoms ?? ZERO)
      : limitPriceAtoms;
    const minAmount =
      orderType === BUY
        ? orderbookConfig?.minBuyOrderAmount
        : orderbookConfig?.minSellOrderAmount;
    const minQuoteValue =
      orderType === BUY
        ? orderbookConfig?.minBuyOrderValue
        : orderbookConfig?.minSellOrderValue;

    if (!amountAtoms.isFinite() || amountAtoms.lte(0)) {
      return amountB
        ? "Order quantity must be at least one quantity tick."
        : undefined;
    }

    if (minAmount !== undefined && amountAtoms.lt(minAmount)) {
      return "Order amount is below the selected orderbook minimum.";
    }

    if (minQuoteValue !== undefined && priceAtoms.gt(0)) {
      const quoteValueAtoms = getQuoteValueAtomsForOrder({
        tokenAmountAtoms: amountAtoms,
        pricePerTokenAtoms: priceAtoms,
        baseTokenDecimals,
      });

      if (quoteValueAtoms.lt(minQuoteValue)) {
        return "Order value is below the selected orderbook minimum.";
      }
    }

    return undefined;
  }, [
    amountB,
    baseTokenDecimals,
    bestLimitAskAtoms,
    bestLimitBidAtoms,
    isMarketTypeMarket,
    quantityAtoms,
    limitPriceAtoms,
    orderType,
    orderbookConfig?.minBuyOrderAmount,
    orderbookConfig?.minBuyOrderValue,
    orderbookConfig?.minSellOrderAmount,
    orderbookConfig?.minSellOrderValue,
  ]);

  const marketBuyBudgetValidationMessage = useMemo(() => {
    if (
      !isMarketTypeMarket ||
      orderType !== BUY ||
      !amountB ||
      !bestLimitAskAtoms
    ) {
      return undefined;
    }

    const quoteBudgetAtoms = priceToAtoms(
      amountB,
      quoteTokenDecimals,
      BigNumber.ROUND_DOWN
    );
    const requiredQuoteAtoms = getQuoteValueAtomsForOrder({
      tokenAmountAtoms: quantityAtoms,
      pricePerTokenAtoms: bestLimitAskAtoms,
      baseTokenDecimals,
      roundingMode: BigNumber.ROUND_UP,
    });

    if (requiredQuoteAtoms.gt(quoteBudgetAtoms)) {
      return "Market buy amount exceeds the quote budget after atom rounding.";
    }

    return undefined;
  }, [
    amountB,
    baseTokenDecimals,
    bestLimitAskAtoms,
    isMarketTypeMarket,
    quantityAtoms,
    orderType,
    quoteTokenDecimals,
  ]);

  const balanceValidationMessage = useMemo(() => {
    if (!amountB) return undefined;
    const balanceSlug = orderType === BUY ? metadata.quoteTokenSlug : slug;
    const balanceAddress = fromAssetSlug(balanceSlug)[0];
    const balance =
      userTokensBalances[balanceSlug] ??
      userTokensBalances[balanceAddress] ??
      ZERO;
    const amountToCheck =
      orderType === BUY
        ? isMarketTypeMarket
          ? amountB
          : orderAmounts?.consideration
        : orderAmounts?.quantity;
    return amountToCheck?.gt(balance)
      ? "The amount entered exceeds your available balance."
      : undefined;
  }, [
    isMarketTypeMarket,
    amountB,
    orderType,
    metadata.quoteTokenSlug,
    orderAmounts,
    slug,
    userTokensBalances,
  ]);

  const orderValidationMessage = isOrderDataLoading
    ? undefined
    : marketConfigValidationMessage ||
      liquidityValidationMessage ||
      orderAmounts?.error ||
      balanceValidationMessage ||
      minOrderValidationMessage ||
      marketBuyBudgetValidationMessage;

  const isEmailWallet = identity?.provider === "dynamic";

  // The order the fee is estimated for. Orderbook depth is refetched every
  // 10 s with a new generated_at, which rebuilds these objects with the same
  // values: the estimate reruns only when a value changes, not on each poll.
  const estimateParams = isMarketTypeMarket
    ? orderType === BUY
      ? marketBuyProps
      : marketSellProps
    : orderType === BUY
      ? limitBuyProps
      : limitSellProps;
  const estimateParamsKey = JSON.stringify(estimateParams);
  const estimateParamsRef = useRef(estimateParams);
  estimateParamsRef.current = estimateParams;
  // total is recomputed on each poll too: compare it by value
  const totalKey = total?.toFixed();

  // Operation estimation effect -------------------------------------------
  useEffect(() => {
    if (
      !isPaidInMvrk ||
      !mavrykToolkit ||
      !totalKey ||
      new BigNumber(totalKey).lte(0) ||
      isOrderDataLoading ||
      hasLimitPriceTickError ||
      orderValidationMessage
    ) {
      setNetworkFee({ status: "idle" });
      return;
    }

    let cancelled = false;
    setNetworkFee({ status: "loading" });

    const t = window.setTimeout(async () => {
      try {
        const estimateFnToUse =
          orderType === BUY ? orderbookBuyEstimation : orderbookSellEstimation;
        const paramsToUse = estimateParamsRef.current;

        // @ts-expect-error // amount is defined
        const res = await estimateFnToUse({
          ...paramsToUse,
          tezos: mavrykToolkit,
        });

        if (cancelled) return;

        if (!res.actionSuccess) {
          // Too little MVRK for the fee or storage burn: say how much, not
          // "try again", which cannot help until the wallet is topped up
          if (res.insufficientMvrk) {
            setNetworkFee({
              status: "ready",
              costMumav: new BigNumber(res.insufficientMvrk.requiredMumav),
              balanceMumav: new BigNumber(res.insufficientMvrk.balanceMumav),
            });
            return;
          }

          throw new Error("Network fee estimate failed");
        }

        const { totalMumav } = summarizeNativeCost(
          res.data.batchOperations ?? []
        );
        const balanceMumav = isEmailWallet
          ? new BigNumber(
              (
                await mavrykToolkit.mv.getBalance(
                  await mavrykToolkit.wallet.pkh()
                )
              ).toString()
            )
          : undefined;

        if (!cancelled) {
          setNetworkFee({
            status: "ready",
            costMumav: totalMumav,
            balanceMumav,
          });
        }
      } catch {
        if (cancelled) return;

        const balanceMumav = isEmailWallet
          ? await mavrykToolkit.wallet
              .pkh()
              .then((address) => mavrykToolkit.mv.getBalance(address))
              .then((balance) => new BigNumber(balance.toString()))
              .catch(() => undefined)
          : undefined;

        if (!cancelled) setNetworkFee({ status: "error", balanceMumav });
      }
    }, 400);

    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [
    estimateParamsKey,
    hasLimitPriceTickError,
    isEmailWallet,
    isOrderDataLoading,
    isPaidInMvrk,
    mavrykToolkit,
    orderType,
    orderValidationMessage,
    totalKey,
  ]);

  // Email wallets cannot review the fee in a wallet window: the panel is the
  // review, so trading waits for a known fee the balance covers
  const isCheckingNetworkFee =
    isPaidInMvrk &&
    isEmailWallet &&
    !orderValidationMessage &&
    !isOrderDataLoading;
  // A pending estimate is not an error: the button shows a loader instead
  const isEstimatingNetworkFee =
    isCheckingNetworkFee && networkFee.status === "loading";
  const networkFeeValidationMessage = (() => {
    if (!isCheckingNetworkFee) return undefined;

    switch (networkFee.status) {
      case "error":
        return networkFee.balanceMumav?.isZero()
          ? "You need MVRK to pay the network fee. Your wallet has 0 MVRK: add some, then try again."
          : "Couldn't estimate the network fee. Try again.";
      case "ready":
        return networkFee.balanceMumav?.lt(networkFee.costMumav)
          ? `Not enough MVRK for the network fee: ${formatMvrk(
              networkFee.costMumav
            )} MVRK needed, ${formatMvrk(networkFee.balanceMumav)} available.`
          : undefined;
      default:
        return undefined;
    }
  })();

  // actual contract calls and their handlers ---------------

  const memoizedToastProps: ContractActionToastProps = useMemo(() => {
    const action = orderType === BUY ? "Buy" : "Sell";

    return {
      pending: TOASTER_UPDATE_DATA_AFTER_ACTION_DATA,
      success: {
        title: `${asset.metadata.symbol} ${action} Order Submitted`,
        message:
          "Your transaction was confirmed. You'll receive a notification when the order is updated.",
      },
    };
  }, [orderType, asset.metadata.symbol]);

  const handleSuccessfulTransaction = useCallback(
    (metadata: ContractActionSuccessMetadata) => {
      setAvtiveTabId(orderType);
      setAmountB(undefined);
      setTotal(undefined);
      setLimitPrice(undefined);
      setOrderExpiryPeriodId(null);
      setNetworkFee({ status: "idle" });
      setIsOrderBookOpen(false);
      onSuccessfulTransaction?.(metadata);
    },
    [onSuccessfulTransaction, orderType, setIsOrderBookOpen]
  );

  // The fee shown when the user clicks is the one they approved
  const getExecutionOverrides = useCallback(() => {
    const fee = networkFeeRef.current;

    return fee.status === "ready"
      ? { approvedNetworkCostMumav: fee.costMumav.toFixed() }
      : {};
  }, []);

  const contractActionOptions = useMemo(
    () => ({
      onSuccess: handleSuccessfulTransaction,
      getExecutionOverrides,
    }),
    [getExecutionOverrides, handleSuccessfulTransaction]
  );

  const buyActionOptions = useMemo(
    () => ({ ...contractActionOptions, action: "orderbook.buy" }),
    [contractActionOptions]
  );
  const sellActionOptions = useMemo(
    () => ({ ...contractActionOptions, action: "orderbook.sell" }),
    [contractActionOptions]
  );

  const { invokeAction: handleMarketBuy, status: buyStatus } =
    useContractAction(
      orderbookBuy,
      marketBuyProps,
      undefined,
      memoizedToastProps,
      buyActionOptions
    );

  const { invokeAction: handleMarketSell, status: sellStatus } =
    useContractAction(
      orderbookSell,
      marketSellProps,
      undefined,
      memoizedToastProps,
      sellActionOptions
    );

  const { invokeAction: handleLimitBuy, status: limitBuyStatus } =
    useContractAction(
      orderbookBuy,
      limitBuyProps,
      undefined,
      memoizedToastProps,
      buyActionOptions
    );

  const { invokeAction: handleLimitSell, status: limitSellStatus } =
    useContractAction(
      orderbookSell,
      limitSellProps,
      undefined,
      memoizedToastProps,
      sellActionOptions
    );

  // prop action to pass
  const buySellActionCb = useMemo(() => {
    if (isMarketTypeMarket) {
      return orderType === BUY ? handleMarketBuy : handleMarketSell;
    }

    return orderType === BUY ? handleLimitBuy : handleLimitSell;
  }, [
    handleLimitBuy,
    handleLimitSell,
    handleMarketBuy,
    handleMarketSell,
    isMarketTypeMarket,
    orderType,
  ]);

  const execution = useOrderbookExecution({
    request: {
      kind: orderType === BUY ? "place_buy_order" : "place_sell_order",
      book: orderbookConfig,
      order: estimateParams,
    },
    // Not the price of a market order: it moves with every depth poll
    inputKey: JSON.stringify([
      orderbookConfig.address,
      orderType,
      marketType,
      amountB?.toFixed(),
      isMarketTypeMarket ? null : limitPrice?.toFixed(),
      orderExpiryPeriodId,
    ]),
    validationMessage:
      orderValidationMessage ||
      networkFeeValidationMessage ||
      (hasLimitPriceTickError
        ? "The limit price does not match the tick size."
        : undefined),
    invokeDirect: buySellActionCb,
    onConfirmed: () => handleSuccessfulTransaction({ confirmation: null }),
    hasInlineFailure: true,
    pendingToast: memoizedToastProps.pending,
  });
  // Nothing to wait for before an order is entered
  const isEstimatingFee =
    isEstimatingNetworkFee ||
    Boolean(total?.gt(0) && !orderValidationMessage && execution.isWaiting);
  const permitVariant =
    orderType === BUY ? "permitPlaceBuyOrder" : "permitPlaceSellOrder";
  const gasLabel = getOrderGasLabel(execution.relayConfig, permitVariant);
  const credits = useCredits(execution.method === "gasless");
  // Only an order that costs Credits needs them; a top-up on its way is
  // checked when the order is sent
  const creditsTone =
    gasLabel !== "Sponsored" && !credits.progress
      ? credits.summary?.tone
      : undefined;
  const [isAddingCredits, setIsAddingCredits] = useState(false);
  const openAddCredits = () => setIsAddingCredits(true);
  const shortage =
    execution.unavailable ??
    (creditsTone === "empty"
      ? getRelayNoticeForCode("FEE_CREDIT_REQUIRED")
      : null);
  const tradeValidationMessage =
    orderValidationMessage ||
    networkFeeValidationMessage ||
    execution.blocker ||
    (shortage ? (
      <GasStationMessage notice={shortage} onAddCredits={openAddCredits} />
    ) : undefined);
  const gasProps =
    execution.method === "gasless"
      ? {
          paymentMode: "gasless" as const,
          gasLabel,
          warningMessage:
            creditsTone === "low" ? (
              <LowCreditsMessage onAddCredits={openAddCredits} />
            ) : undefined,
          gasFee: ZERO,
          // Not sent with a permit
          orderbookFee: undefined,
        }
      : { gasFee, orderbookFee };

  const handleCloseTradeConfirmation = useCallback(() => {
    setIsTradeConfirmationOpen(false);
  }, []);

  const isTradeBlocked = Boolean(tradeValidationMessage);
  const handleConfirmedBuySellAction = useCallback(() => {
    if (
      isOrderDataLoading ||
      isEstimatingFee ||
      isTradeBlocked ||
      hasLimitPriceTickError
    )
      return;
    void execution.execute();

    const isBuyAction = orderType === BUY;
    const actionName = isMarketTypeMarket
      ? isBuyAction
        ? "buy_base_token"
        : "sell_base_token"
      : isBuyAction
        ? "limit_buy_base_token"
        : "limit_sell_base_token";
    const eventLabel = isMarketTypeMarket
      ? isBuyAction
        ? "Buy base token"
        : "Sell base token"
      : isBuyAction
        ? "Limit Buy base token"
        : "Limit Sell base token";

    gtag.event({
      action: actionName,
      category: eventLabel,
      label: eventLabel,
    });
  }, [
    execution,
    isMarketTypeMarket,
    orderType,
    isOrderDataLoading,
    isEstimatingFee,
    isTradeBlocked,
    hasLimitPriceTickError,
  ]);

  const handleBuySellAction = useCallback(() => {
    if (hasOrders === true) {
      handleConfirmedBuySellAction();
      return;
    }

    setIsTradeConfirmationOpen(true);
  }, [handleConfirmedBuySellAction, hasOrders]);

  // status of the operation
  const status = useMemo(
    () =>
      pickStatusFromMultiple(
        buyStatus,
        sellStatus,
        limitBuyStatus,
        limitSellStatus,
        execution.status
      ),
    [buyStatus, execution.status, limitBuyStatus, limitSellStatus, sellStatus]
  );

  const closeOrderBook = useCallback(() => {
    setIsOrderBookOpen(false);
  }, [setIsOrderBookOpen]);

  const orderBookCloseButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isOrderBookOpen || !orderBookContainer) return;

    const previousFocus = document.activeElement;
    orderBookCloseButtonRef.current?.focus({ preventScroll: true });

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeOrderBook();
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      if (
        previousFocus instanceof HTMLElement &&
        previousFocus.isConnected &&
        (orderBookContainer.contains(document.activeElement) ||
          document.activeElement === document.body)
      ) {
        previousFocus.focus({ preventScroll: true });
      }
    };
  }, [closeOrderBook, isOrderBookOpen, orderBookContainer]);

  const handleOrderBookPriceSelect = useCallback(
    (price: number) => {
      if (marketType !== "limit" || !Number.isFinite(price) || price <= 0)
        return;

      setLimitPrice((currentPrice) => {
        const nextPrice = new BigNumber(price);

        return currentPrice?.eq(nextPrice) ? currentPrice : nextPrice;
      });
    },
    [marketType]
  );

  useEffect(() => {
    onOrderBookVisibilityChange?.(isOrderBookOpen);
  }, [isOrderBookOpen, onOrderBookVisibilityChange]);

  const orderBookTable = (
    <OrderBookTable
      baseTokenDecimals={baseTokenDecimals}
      baseTokenSymbol={selectedAssetMetadata.symbol}
      enabled={true}
      onPriceClick={isMarketTypeMarket ? undefined : handleOrderBookPriceSelect}
      quoteTokenDecimals={quoteTokenDecimals}
      quoteTokenSymbol={quoteAssetmetadata.symbol}
      referencePrice={tokenPrice.toNumber()}
      rwaAddress={asset.address}
    />
  );

  return (
    <>
      {orderBookContainer ? (
        isOrderBookOpen &&
        createPortal(
          <section
            aria-label="Order Book and Last Trades"
            className={styles.inlineOrderBookPanel}
          >
            <button
              ref={orderBookCloseButtonRef}
              type="button"
              aria-label="Hide Order Book"
              className={styles.orderBookCloseButton}
              onClick={closeOrderBook}
            >
              <RIcon name="close" size="small" />
            </button>
            {orderBookTable}
          </section>,
          orderBookContainer
        )
      ) : (
        // Mobile (Figma "Trade Mobile · Order Book" 8828:96926): a bottom
        // sheet titled with the asset; the book scrolls inside it
        <CustomPopup
          className={styles.orderBookSheet}
          contentLabel={`${asset.metadata.name} Order Book`}
          contentPosition="bottom"
          isOpen={isOrderBookOpen}
          onRequestClose={closeOrderBook}
        >
          <div className={styles.orderBookSheetBody}>
            <div className={styles.orderBookSheetHeader}>
              <span aria-hidden="true" className={styles.orderBookSheetSlot} />
              <RText
                className={styles.orderBookSheetTitle}
                size="body-m"
                weight="medium"
              >
                {asset.metadata.name}
              </RText>
              <button
                aria-label="Hide Order Book"
                className={styles.orderBookSheetClose}
                onClick={closeOrderBook}
                type="button"
              >
                <RIcon name="close" size="medium" />
              </button>
            </div>
            <div className={styles.orderBookSheetTable}>{orderBookTable}</div>
          </div>
          {orderBookFooter ? (
            <div className={styles.orderBookSheetFooter}>{orderBookFooter}</div>
          ) : null}
        </CustomPopup>
      )}
      {execution.method === "gasless" ? (
        <AddGasCredits
          isOpen={isAddingCredits}
          onClose={() => setIsAddingCredits(false)}
        />
      ) : null}
      <TradeConfirmationPopup
        isOpen={!hasOrders && isTradeConfirmationOpen}
        onCancel={handleCloseTradeConfirmation}
        onContinue={handleConfirmedBuySellAction}
      />

      <div className={styles.buySellRoot}>
        {configError && (
          <button type="button" onClick={onRetryConfig}>
            Retry Configuration
          </button>
        )}
        <div className={styles.tradeControls}>
          <div
            aria-label="Order side"
            className={styles.sideTabs}
            role="tablist"
          >
            {tabs.map((tab) => {
              const isActive = tab.id === activetabId;

              return (
                <button
                  aria-selected={isActive}
                  className={clsx(
                    styles.sideTab,
                    isActive && styles.sideTabActive
                  )}
                  key={tab.id}
                  onClick={() => tab.handleClick?.(tab.id)}
                  role="tab"
                  type="button"
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <RHoverSwitch
            aria-label="Order mode"
            className={styles.marketDropdown}
            onChange={handleMarketChange}
            options={MARKET_ORDER_MODE_OPTIONS}
            value={marketType}
          />
        </div>

        {(activetabId === BUY || activetabId === SELL) &&
          (marketType === "market" ? (
            <BuySellScreen
              metadata={metadata}
              marketAmounts={orderAmounts}
              tokenAddress={asset.address}
              actionCb={handleBuySellAction}
              actionType={activetabId}
              amount={amountB}
              setAmount={setAmountB}
              total={total}
              tokenPrice={tokenPrice}
              {...gasProps}
              apy={asset.apy}
              failureMessage={
                execution.failure ? (
                  <GasStationMessage
                    notice={execution.failure}
                    onAddCredits={openAddCredits}
                  />
                ) : undefined
              }
              status={status}
              isOrderDataLoading={isOrderDataLoading}
              validationMessage={tradeValidationMessage}
              isEstimatingFee={isEstimatingFee}
            />
          ) : (
            <BuySellLimitScreen
              alignedQuantity={orderAmounts?.quantity}
              rawTickSize={rawTickSize}
              limitPrice={limitPrice}
              marketTokenPrice={tokenPrice}
              setLimitPrice={setLimitPrice}
              metadata={metadata}
              tokenAddress={asset.address}
              actionCb={handleBuySellAction}
              actionType={activetabId}
              amount={amountB}
              setAmount={setAmountB}
              orderExpiryPeriodId={orderExpiryPeriodId}
              setOrderExpiryPeriodId={setOrderExpiryPeriodId}
              total={total}
              {...gasProps}
              apy={asset.apy}
              failureMessage={
                execution.failure ? (
                  <GasStationMessage
                    notice={execution.failure}
                    onAddCredits={openAddCredits}
                  />
                ) : undefined
              }
              status={status}
              isOrderDataLoading={isOrderDataLoading}
              validationMessage={tradeValidationMessage}
              isEstimatingFee={isEstimatingFee}
            />
          ))}
      </div>
    </>
  );
};
