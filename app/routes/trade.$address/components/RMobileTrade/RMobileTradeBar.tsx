import { BUY, SELL, type OrderType } from "~/lib/organisms/PriceSection/consts";

import styles from "./RMobileTrade.module.css";

type RMobileTradeBarProps = {
  /** Primary sale: Buy only */
  isPrimary: boolean;
  onTrade: (side: OrderType) => void;
  className?: string;
};

/**
 * Figma "sticky trade bar" (8902:105539): Buy and Sell, 12px apart, stuck
 * to the bottom above the tab bar on the mobile asset page and in the
 * Order Book sheet opened from it. A primary sale has Buy alone.
 */
export function RMobileTradeBar({
  isPrimary,
  onTrade,
  className,
}: RMobileTradeBarProps) {
  return (
    <div className={className ?? styles.tradeBar}>
      <button
        className={`${styles.tradeButton} ${styles.buyButton}`}
        onClick={() => onTrade(BUY)}
        type="button"
      >
        Buy
      </button>
      {isPrimary ? null : (
        <button
          className={`${styles.tradeButton} ${styles.sellButton}`}
          onClick={() => onTrade(SELL)}
          type="button"
        >
          Sell
        </button>
      )}
    </div>
  );
}
