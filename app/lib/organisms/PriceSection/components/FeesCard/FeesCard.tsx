import { FC, useMemo, useState } from "react";

import clsx from "clsx";
import { renderToStaticMarkup } from "react-dom/server";
import { InfoTooltip } from "~/lib/organisms/InfoTooltip";

import { BigNumber } from "bignumber.js";
import Money from "~/lib/atoms/Money";
import { toLocalFormat } from "~/lib/formaters/formaters";
import { useUsdToTokenRates } from "~/lib/fiat-currency";
import { MVRK_ASSET_SLUG } from "~/lib/metadata";

import styles from "./styles.module.css";
import { calculateOrderSummaryValues } from "./FeesCard.utils";
import { RIcon } from "~/lib/atoms/RIcon";

type FeesCardProps = {
  className?: string;
  gasFee?: BigNumber.Value;
  /** Gas Credits: who covers the gas, instead of fees in MVRK */
  gasLabel?: string;
  orderbookFee?: BigNumber.Value;
  pricePerShare?: BigNumber.Value;
  totalAmount?: BigNumber.Value;
  annualYield?: number;
  includedPurchaseFee?: BigNumber.Value;
  isLimitOrder?: boolean;
};

export const FeesCard: FC<FeesCardProps> = ({
  className,
  gasFee,
  gasLabel,
  orderbookFee,
  pricePerShare,
  totalAmount = 0,
  annualYield,
  includedPurchaseFee,
  isLimitOrder = false,
}) => {
  // Collapsed by default on every screen size
  const [isOpen, setIsOpen] = useState(false);
  const usdToTokenRates = useUsdToTokenRates();
  const mvrkUsdRate = usdToTokenRates[MVRK_ASSET_SLUG];
  const {
    gasFeeUsd,
    orderbookFeeUsd,
    platformFeeUsd,
    pricePerShare: displayPricePerShare,
    totalValue,
  } = useMemo(
    () =>
      calculateOrderSummaryValues({
        gasFee,
        orderbookFee,
        feeUsdRate: mvrkUsdRate,
        orderValue: totalAmount,
        pricePerShare,
      }),
    [mvrkUsdRate, gasFee, orderbookFee, pricePerShare, totalAmount]
  );

  const annualIncome = new BigNumber(totalAmount)
    .times(annualYield ?? 0)
    .dividedBy(100);
  const formattedTotal = toLocalFormat(totalValue, {
    decimalPlaces: Math.min(6, Math.max(2, totalValue.decimalPlaces() ?? 0)),
    roundingMode: BigNumber.ROUND_HALF_UP,
  });

  const feeTooltip = renderToStaticMarkup(
    <div className={styles.feeTooltip}>
      {[
        {
          label:
            includedPurchaseFee === undefined
              ? "Orderbook Fee"
              : "Purchase Fee (included)",
          value:
            includedPurchaseFee === undefined
              ? orderbookFee === undefined
                ? "-"
                : `$${orderbookFeeUsd.toFixed(6)}`
              : `$${new BigNumber(includedPurchaseFee).toFixed(6)}`,
        },
        {
          label: "Gas Fee",
          value: gasFee === undefined ? "-" : `$${gasFeeUsd.toFixed(6)}`,
        },
      ].map(({ label, value }) => (
        <div className={styles.feeTooltipRow} key={label}>
          <span>{label}</span>
          <span className={styles.feeTooltipValue}>{value}</span>
        </div>
      ))}
    </div>
  );

  return (
    <section className={clsx(styles.card, className)}>
      <button
        type="button"
        aria-expanded={isOpen}
        className={styles.summaryButton}
        onClick={() => setIsOpen((currentIsOpen) => !currentIsOpen)}
      >
        <span className={styles.summaryLabel}>Order Summary</span>
        <span className={styles.summaryValue}>
          <span className={styles.summaryAmount}>${formattedTotal}</span>
          <RIcon
            className={styles.arrowIcon}
            name={"arrow-short-up"}
            size="medium"
          />
        </span>
      </button>

      <div
        aria-hidden={!isOpen}
        className={clsx(styles.summaryPanel, isOpen && styles.summaryPanelOpen)}
      >
        <div className={styles.summaryContent}>
          <div className={styles.summaryContentInner}>
            <div className={styles.details}>
              <div className={styles.detailRow}>
                <span>
                  {isLimitOrder ? "Price per share" : "Est. price per share"}
                </span>
                <span className={styles.detailValue}>
                  $
                  <Money fiat tooltip={false}>
                    {displayPricePerShare}
                  </Money>
                </span>
              </div>

              {gasLabel ? (
                <div className={styles.detailRow}>
                  <span>Gas Fee</span>
                  <span className={styles.detailValue}>{gasLabel}</span>
                </div>
              ) : (
                <div className={styles.detailRow}>
                  <div className={styles.feeLabel}>
                    <span>Platform Fee</span>
                    <InfoTooltip
                      content={feeTooltip}
                      allowHTML
                      className={styles.feeInfoIcon}
                    />
                  </div>
                  <span className={styles.detailValue}>
                    ~ $
                    {platformFeeUsd.plus(includedPurchaseFee ?? 0).toFixed(6)}
                  </span>
                </div>
              )}
              {annualYield !== undefined && (
                <div className={styles.detailRow}>
                  <span>Est. Annual Income</span>
                  <span className={styles.annualIncome}>
                    {annualIncome.isFinite()
                      ? `$${annualIncome.toFixed(2)}/y`
                      : "-"}
                  </span>
                </div>
              )}
            </div>

            <div className={styles.divider} />

            <div className={styles.totalRow}>
              <span>Total</span>
              <span className={styles.totalValue}>${formattedTotal}</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
