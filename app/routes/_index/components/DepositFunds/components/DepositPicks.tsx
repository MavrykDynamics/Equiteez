import { BigNumber } from "bignumber.js";
import useEmblaCarousel from "embla-carousel-react";

import type { AssetType } from "~/lib/apis/rwa/assets/assets.types";
import { RButton } from "~/lib/atoms/RButton";
import { RIcon } from "~/lib/atoms/RIcon";
import { usePrevNextButtons } from "~/lib/ui/use-embla-buttons";
import { useAssetsContext } from "~/providers/AssetsProvider/assets.provider";
import { useAssetPrice } from "~/providers/AssetsProvider/hooks/useAssetPrice";
import { AssetBadge } from "~/routes/_index/components/AssetBadge/AssetBadge";

import styles from "./DepositPicks.module.css";

const PICKS_COUNT = 3;

type DepositPicksProps = {
  /** wUSDT expected on Mavryk; null hides "Your deposit buys". */
  amount: BigNumber | null;
  onInvest: (assetAddress: string) => void;
};

/** Whole shares from 10 up, never more than the deposit buys. */
const formatShares = (shares: BigNumber) =>
  shares.toFormat(shares.gte(10) ? 0 : 2, BigNumber.ROUND_DOWN);

function PickCard({
  asset,
  amount,
  onInvest,
}: { asset: AssetType } & DepositPicksProps) {
  const { price } = useAssetPrice(asset);
  const shares = amount && price ? amount.div(price) : null;
  const metrics = [
    { label: "Price", value: price && `$${new BigNumber(price).toFormat(2)}` },
    {
      label: "Annual return",
      value: asset.apy !== null && `${new BigNumber(asset.apy).toFormat()}%`,
    },
    {
      label: "Your deposit buys",
      value: shares?.gte(0.01) && `≈ ${formatShares(shares)} shares`,
    },
  ].filter((metric): metric is { label: string; value: string } =>
    Boolean(metric.value)
  );

  return (
    <article className={styles.card}>
      <img alt="" className={styles.image} src={asset.profile.image_url} />
      <span className={styles.badge}>
        <AssetBadge asset={asset} />
      </span>
      <h4 className={styles.name}>{asset.metadata.name}</h4>
      <p className={styles.description}>
        {asset.profile.tagline ?? asset.profile.description}
      </p>
      <dl className={styles.metrics}>
        {metrics.map(({ label, value }) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <RButton
        aria-label={`Invest in ${asset.metadata.name}`}
        className={styles.invest}
        onClick={() => onInvest(asset.address)}
        size="small"
        tone="white"
      >
        Invest Now
      </RButton>
    </article>
  );
}

/**
 * "Picked for your deposit": the first assets of the marketplace order that
 * have a picture. There is no recommendation service to ask.
 */
export function DepositPicks({ amount, onInvest }: DepositPicksProps) {
  const { assets } = useAssetsContext();
  const [emblaRef, emblaApi] = useEmblaCarousel({
    align: "start",
    containScroll: false,
  });
  const {
    activeIndex,
    prevBtnDisabled,
    nextBtnDisabled,
    onPrevButtonClick,
    onNextButtonClick,
  } = usePrevNextButtons(emblaApi);
  const picks = assets
    .filter((asset) => asset.profile.image_url)
    .slice(0, PICKS_COUNT);
  if (!picks.length) return null;
  const hasControls = picks.length > 1;

  return (
    <section aria-label="Picked for your deposit" className={styles.picks}>
      <div className={styles.header}>
        <h3 className={styles.title}>Picked for your deposit</h3>
        {hasControls && (
          <div className={styles.controls}>
            <span aria-live="polite" className={styles.count}>
              {activeIndex + 1} / {picks.length}
            </span>
            <button
              aria-label="Previous asset"
              className={styles.arrow}
              disabled={prevBtnDisabled}
              onClick={onPrevButtonClick}
              type="button"
            >
              <RIcon name="arrow-short-left" size="small" />
            </button>
            <button
              aria-label="Next asset"
              className={styles.arrow}
              disabled={nextBtnDisabled}
              onClick={onNextButtonClick}
              type="button"
            >
              <RIcon name="arrow-short-right" size="small" />
            </button>
          </div>
        )}
      </div>
      <div className={styles.viewport} ref={emblaRef}>
        <div className={styles.track}>
          {picks.map((asset) => (
            <div className={styles.slide} key={asset.address}>
              <PickCard amount={amount} asset={asset} onInvest={onInvest} />
            </div>
          ))}
        </div>
      </div>
      {hasControls && (
        <div aria-hidden="true" className={styles.dots}>
          {picks.map((asset, index) => (
            <span
              data-active={index === activeIndex || undefined}
              key={asset.address}
            />
          ))}
        </div>
      )}
    </section>
  );
}
