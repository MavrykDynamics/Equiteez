import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { useNavigate, useParams } from "@remix-run/react";
import clsx from "clsx";

import { AssetGallerySlider } from "./components/AssetGallery/AssetGallerySlider";
import { AssetDetails } from "./components/AssetDetails/AssetDetails";
import { Container } from "~/lib/atoms/Container/Container";
import { useAssetsContext } from "~/providers/AssetsProvider/assets.provider";
import { AssetTabs } from "~/routes/trade.$address/components/AssetTabs/AssetTabs";
import {
  BuySellPanel,
  type OrderSideRequest,
} from "~/routes/trade.$address/components/BuySellPanel/BuySellPanel";
import { ChartBlock } from "~/routes/trade.$address/components/ChartBlock/ChartBlock";
import { RChartStats } from "./components/ChartBlock/RChartStats";
import styles from "./styles.module.css";
import { RText } from "~/lib/atoms/RTypography/RText";
import { RButton } from "~/lib/atoms/RButton";
import { ROUTES } from "~/consts";
import { TABLET_WIDTH } from "~/hooks/useWindowDimensions";
import { RPrimarySaleSummary } from "./components/RPrimarySaleSummary/RPrimarySaleSummary";
import { RPrimaryPriceLabelGroup } from "./components/RPriceLabelGroup/RPrimaryPriceLabelGroup";
import { TradePageSkeleton } from "./components/TradePageSkeleton/TradePageSkeleton";
import { RSkeletonReveal } from "~/lib/atoms/RSkeleton";
import type { OrderType } from "~/lib/organisms/PriceSection/consts";
import { RMobileTradeBar } from "./components/RMobileTrade/RMobileTradeBar";
import { RTradeTicket } from "./components/RMobileTrade/RTradeTicket";
import mobileTradeStyles from "./components/RMobileTrade/RMobileTrade.module.css";

const MOBILE_QUERY = `(max-width: ${TABLET_WIDTH}px)`;

const subscribeToMobileViewport = (onChange: () => void) => {
  const mediaQuery = window.matchMedia(MOBILE_QUERY);
  mediaQuery.addEventListener("change", onChange);
  return () => mediaQuery.removeEventListener("change", onChange);
};

// Server render assumes desktop so the desktop layout never remounts on hydrate
const useIsMobileViewport = () =>
  useSyncExternalStore(
    subscribeToMobileViewport,
    () => window.matchMedia(MOBILE_QUERY).matches,
    () => false
  );

export default function TradePage() {
  const { address } = useParams();
  const { assets, assetError, isLoading } = useAssetsContext();
  const navigate = useNavigate();

  const asset = assets.find((item) => item.address === address);
  const [isOrderBookOpen, setIsOrderBookOpen] = useState(false);
  const isMobile = useIsMobileViewport();
  const isDesktop = !isMobile;
  const [orderBookContainer, setOrderBookContainer] =
    useState<HTMLDivElement | null>(null);
  // Mobile: Buy / Sell open the order ticket, a full-screen modal over the
  // page, on that side
  const [isTicketOpen, setIsTicketOpen] = useState(false);
  const [sideRequest, setSideRequest] = useState<OrderSideRequest | null>(null);

  const handleTrade = useCallback((side: OrderType) => {
    setIsOrderBookOpen(false);
    setSideRequest({ side, id: Date.now() });
    setIsTicketOpen(true);
  }, []);
  const closeTicket = useCallback(() => setIsTicketOpen(false), []);

  useEffect(() => {
    setIsOrderBookOpen(false);
    setIsTicketOpen(false);
  }, [address]);

  if (!asset) {
    // Same element type and position as the loaded page below, so React keeps
    // this RSkeletonReveal mounted and wipes the page in once assets arrive
    if (isLoading && !assets.length) {
      return (
        <RSkeletonReveal isLoading skeleton={<TradePageSkeleton />}>
          {null}
        </RSkeletonReveal>
      );
    }

    return (
      <Container className={styles.notFoundWrapper}>
        <RText size="body-l" weight="medium">
          {assetError
            ? "Unable to load assets. Please try again."
            : "Asset not found"}
        </RText>
        <RButton
          onClick={() => navigate(ROUTES.home)}
          variant="secondary"
          tone="black"
        >
          Back To Home Page
        </RButton>
      </Container>
    );
  }

  const isPrimary = asset.profile.lifecycle === "primary_issuance";
  const gallery = (
    <AssetGallerySlider
      key={asset.address}
      images={asset.profile.gallery.map((item) => item.url)}
      name={asset.metadata.name}
      size={isPrimary ? "large" : "compact"}
      overlay={
        isPrimary ? (
          <div className={styles.primaryPrice}>
            <RPrimaryPriceLabelGroup assetAddress={asset.address} />
          </div>
        ) : undefined
      }
    />
  );

  const buySellPanel = (
    <BuySellPanel
      key={`${asset.address}:${asset.orderbook?.address ?? ""}`}
      asset={asset}
      isPrimary={isPrimary}
      isOrderBookOpen={isOrderBookOpen}
      orderBookContainer={!isPrimary && isDesktop ? orderBookContainer : null}
      // Mobile Order Book sheet opened from the page: Buy / Sell under it
      orderBookFooter={
        isMobile && !isTicketOpen ? (
          <RMobileTradeBar
            className={mobileTradeStyles.sheetTradeBar}
            isPrimary={isPrimary}
            onTrade={handleTrade}
          />
        ) : undefined
      }
      onOrderPlaced={isMobile ? closeTicket : undefined}
      setIsOrderBookOpen={setIsOrderBookOpen}
      sideRequest={sideRequest}
    />
  );

  return (
    <RSkeletonReveal isLoading={false} skeleton={<TradePageSkeleton />}>
      <Container className={styles.tradeContainer}>
        <div className={clsx(styles.contentBlock, isPrimary && styles.primary)}>
          <div className={styles.mainContent}>
            <AssetDetails asset={asset} />
            {isPrimary ? (
              <div className={styles.primaryGallery}>
                {gallery}
                <RChartStats asset={asset} />
              </div>
            ) : (
              <ChartBlock
                asset={asset}
                isOrderBookOpen={isOrderBookOpen}
                orderBookContainerRef={setOrderBookContainer}
                onOrderBookToggle={() =>
                  setIsOrderBookOpen((isOpen) => !isOpen)
                }
              />
            )}
            {!isPrimary && (
              <div className={styles.chartStats}>
                <RChartStats asset={asset} />
              </div>
            )}
            {isPrimary ? (
              <div className={styles.primaryTabs}>
                <AssetTabs asset={asset} />
              </div>
            ) : (
              <AssetTabs asset={asset} />
            )}
          </div>

          <div className={styles.tradeColumn}>
            <div className={styles.tradeColumnContent}>
              {isPrimary ? (
                <RPrimarySaleSummary assetAddress={asset.address} />
              ) : (
                gallery
              )}
              {isMobile ? null : (
                <div className={styles.buySellContainer}>{buySellPanel}</div>
              )}
            </div>
          </div>
        </div>
      </Container>

      {/* Mobile (Figma "Trade Mobile"): Buy / Sell stuck above the tab bar;
          the ticket keeps the panel mounted while closed */}
      {isMobile ? (
        <>
          <RMobileTradeBar isPrimary={isPrimary} onTrade={handleTrade} />
          <RTradeTicket
            asset={asset}
            isOpen={isTicketOpen}
            onClose={closeTicket}
            onOrderBookOpen={
              isPrimary ? undefined : () => setIsOrderBookOpen(true)
            }
            title={`${isPrimary ? "Buy" : "Trade"} ${asset.metadata.symbol}`}
          >
            {buySellPanel}
          </RTradeTicket>
        </>
      ) : null}
    </RSkeletonReveal>
  );
}
