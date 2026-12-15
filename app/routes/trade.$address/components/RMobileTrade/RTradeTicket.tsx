import { useEffect, useRef, type ReactNode } from "react";
import clsx from "clsx";

import type { AssetType } from "~/lib/apis/rwa/assets/assets.types";
import Money from "~/lib/atoms/Money";
import { RIcon } from "~/lib/atoms/RIcon";
import { RText } from "~/lib/atoms/RTypography/RText";
import { OrderBookToggleButton } from "~/lib/organisms/OrderBookPopup/OrderBookPopup";
import { useAssetPrice } from "~/providers/AssetsProvider/hooks/useAssetPrice";

import styles from "./RMobileTrade.module.css";

const ORDER_BOOK_LABELS = { hide: "Order Book", show: "Order Book" };

type RTradeTicketProps = {
  asset: AssetType;
  /** The buy / sell panel: stays mounted while the ticket is closed */
  children: ReactNode;
  isOpen: boolean;
  onClose: () => void;
  /** Secondary market: the Order Book button in the asset strip */
  onOrderBookOpen?: () => void;
  title: string;
};

/**
 * Mobile order ticket (Figma "Trade Mobile · Ticket", 8813:11735): a
 * full-screen modal over the asset page with a back arrow, the asset strip
 * (name, price, 24h change, Order Book) and the buy / sell panel. Hidden
 * rather than unmounted when closed, so the panel keeps its state and the
 * Order Book it owns still opens from the asset page.
 */
export function RTradeTicket({
  asset,
  children,
  isOpen,
  onClose,
  onOrderBookOpen,
  title,
}: RTradeTicketProps) {
  const ticketRef = useRef<HTMLDivElement>(null);

  // Closed: out of the tab order and the accessibility tree (React 18 has
  // no `inert` prop)
  useEffect(() => {
    ticketRef.current?.toggleAttribute("inert", !isOpen);
  }, [isOpen]);

  // Page scroll stays put behind the ticket; Escape closes it like a modal
  useEffect(() => {
    if (!isOpen) return;

    const root = document.documentElement;
    const previousOverflow = root.style.overflow;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    root.style.overflow = "hidden";
    // The dialog itself takes focus (no ring on the back arrow)
    ticketRef.current?.focus({ preventScroll: true });

    const handleKeyDown = (event: KeyboardEvent) => {
      // A sheet opened over the ticket (Order Book, first investment)
      // handles its own Escape
      if (
        event.key === "Escape" &&
        !document.querySelector(".ReactModal__Overlay")
      ) {
        onClose();
      }
    };
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      root.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKeyDown);
      previouslyFocused?.focus?.({ preventScroll: true });
    };
  }, [isOpen, onClose]);

  return (
    <div
      aria-hidden={!isOpen}
      aria-label={title}
      aria-modal={isOpen || undefined}
      className={clsx(styles.ticket, isOpen && styles.ticketOpen)}
      ref={ticketRef}
      role="dialog"
      tabIndex={-1}
    >
      <div className={styles.ticketHeader}>
        <button
          aria-label="Back"
          className={styles.backButton}
          onClick={onClose}
          type="button"
        >
          <RIcon name="arrow-long-left" size="medium" />
        </button>
        <RText className={styles.ticketTitle} size="body-m" weight="medium">
          {title}
        </RText>
        <span aria-hidden="true" className={styles.headerSpacer} />
      </div>

      <TicketAssetStrip asset={asset} onOrderBookOpen={onOrderBookOpen} />

      <div className={styles.ticketPanel}>{children}</div>
    </div>
  );
}

function TicketAssetStrip({
  asset,
  onOrderBookOpen,
}: {
  asset: AssetType;
  onOrderBookOpen?: () => void;
}) {
  const { isNegative, price, priceChange } = useAssetPrice(asset);

  return (
    <div className={styles.assetStrip}>
      <div className={styles.assetIdentity}>
        <img
          alt=""
          className={styles.assetImage}
          decoding="async"
          src={asset.profile.image_url}
        />
        <div className={styles.assetText}>
          <span className={styles.assetNames}>
            <RText className={styles.assetName} size="body-sm" weight="medium">
              {asset.metadata.name}
            </RText>
            <RText
              className={styles.assetSymbol}
              color="neutral-700"
              size="body-sm"
            >
              {asset.metadata.symbol}
            </RText>
          </span>
          <span className={styles.assetPrice}>
            <RText size="body-sm" weight="medium">
              {price === undefined ? (
                "—"
              ) : (
                <>
                  $
                  <Money fiat tooltip={false}>
                    {price}
                  </Money>
                </>
              )}
            </RText>
            {priceChange.percentage ? (
              <span
                className={clsx(
                  styles.assetChange,
                  isNegative ? styles.negative : styles.positive
                )}
              >
                <RIcon
                  aria-hidden="true"
                  className={styles.changeIcon}
                  name={isNegative ? "trending-down" : "trending-up"}
                  // Cropped to the triangle, with 0.5 around so the tip is
                  // not clipped
                  viewBox="8.16667 7.5 7.66667 5"
                />
                <RText
                  color={isNegative ? "red-500" : "green-500"}
                  size="body-s"
                >
                  {isNegative ? "-" : "+"}
                  <Money fiat tooltip={false}>
                    {Math.abs(priceChange.percentage)}
                  </Money>
                  %
                </RText>
              </span>
            ) : null}
          </span>
        </div>
      </div>
      {onOrderBookOpen ? (
        <OrderBookToggleButton
          isOpen={false}
          labels={ORDER_BOOK_LABELS}
          onClick={onOrderBookOpen}
        />
      ) : null}
    </div>
  );
}
