import { useId, useState } from "react";
import BigNumber from "bignumber.js";
import { Link } from "@remix-run/react";
import clsx from "clsx";

import { ROUTES } from "~/consts";
import Money from "~/lib/atoms/Money";
import { RButton } from "~/lib/atoms/RButton";
import { RIcon } from "~/lib/atoms/RIcon";
import { RSkeleton } from "~/lib/atoms/RSkeleton";
import { RTooltip } from "~/lib/atoms/RTooltip";
import { RText } from "~/lib/atoms/RTypography/RText";
import { toFiatPrice, toLocalFormat } from "~/lib/formaters/formaters";
import { formatTime } from "~/lib/utils/date";
import { getTrimmedHash } from "~/lib/utils/hash";
import { usePortfolioContext } from "~/providers/PortfolioProvider/portfolio.provider";
import { OperationHash } from "~/routes/portfolio.activity/components/TransactionHistoryTab/OperationHash";
import { AssetIcon } from "~/templates/AssetIcon";

import { GasCreditsBlock } from "../GasCreditsBlock";
import type { WalletPanelView } from "./DynamicWalletPanel";
import {
  AssetBadge,
  BuyMvrkLink,
  hasPrice,
  HIDDEN_VALUE,
  NETWORK_LABEL,
} from "./parts";
import {
  useWalletPanelAssets,
  type WalletPanelAsset,
} from "./useWalletPanelAssets";
import styles from "./DynamicWalletPanel.module.css";

const SKELETON_ROWS = 3;

const OTHER_ASSETS_WARNING =
  "Not EQTZ assets or listed stablecoins. Anyone can create an asset with any name, so check the contract before trusting one.";

const ASSETS_HINT =
  "All assets shown are strictly those held in your on-chain wallet. It does not include assets and stables held in orders.";

type HomeViewProps = {
  address: string;
  isValueHidden: boolean;
  onAddCredits: () => void;
  onClose: () => void;
  onNavigate: (view: WalletPanelView) => void;
  onSignOut: () => void;
  onToggleValueHidden: () => void;
};

export function HomeView({
  address,
  isValueHidden,
  onAddCredits,
  onClose,
  onNavigate,
  onSignOut,
  onToggleValueHidden,
}: HomeViewProps) {
  const { portfolio, wallet, isPortfolioLoading, portfolioUpdatedAt } =
    usePortfolioContext();
  const { assets, isLoading } = useWalletPanelAssets();
  const mainAssets = assets.filter((asset) => asset.kind !== "other");
  const otherAssets = assets.filter((asset) => asset.kind === "other");
  const totalValue = portfolio?.total_value ?? wallet?.account_value ?? 0;
  const home: WalletPanelView = { name: "home" };

  return (
    <div className={clsx(styles.view, styles.homeView)}>
      {/* Phones only (CSS): the full-screen panel has no outside to tap */}
      <div className={clsx(styles.viewHeader, styles.homeHeader)}>
        <RText size="body-m" weight="medium">
          Wallet
        </RText>
        <button
          aria-label="Close wallet"
          className={styles.iconButton}
          onClick={onClose}
          type="button"
        >
          <RIcon name="close" size="medium" />
        </button>
      </div>
      <div className={styles.portfolioCard}>
        <div>
          <div className={styles.portfolioLabelRow}>
            <RText color="neutral-700" size="body-s">
              Portfolio value
            </RText>
            <RText color="neutral-700" size="body-s">
              {NETWORK_LABEL}
            </RText>
          </div>
          <div className={styles.portfolioValueRow}>
            {isPortfolioLoading ? (
              <RSkeleton className={styles.portfolioValueSkeleton} />
            ) : (
              <span
                className={styles.portfolioValue}
                // The other state, drawn invisibly underneath: both take the
                // wider of the two, so the eye button does not move
                data-width={
                  isValueHidden
                    ? toWidthPlaceholder(totalValue)
                    : HIDDEN_PORTFOLIO_VALUE
                }
              >
                {isValueHidden ? (
                  <span>{HIDDEN_PORTFOLIO_VALUE}</span>
                ) : (
                  <span>
                    $
                    <Money fiat tooltip={false}>
                      {totalValue}
                    </Money>
                  </span>
                )}
              </span>
            )}
            <button
              aria-label={
                isValueHidden ? "Show portfolio value" : "Hide portfolio value"
              }
              aria-pressed={isValueHidden}
              className={styles.iconButton}
              onClick={onToggleValueHidden}
              type="button"
            >
              <RIcon
                className={styles.mutedIcon}
                name={isValueHidden ? "eye-off" : "eye"}
                size="medium"
              />
            </button>
          </div>
        </div>
        <div className={styles.addressRow}>
          {/* Copy and Nexus as everywhere in Portfolio (Figma
              "wallet/portfolio card": copy · arrow right after the address) */}
          <OperationHash
            className={styles.cardAddress}
            copyIconSize="medium"
            copyLabel="Copy address"
            display="full"
            hasBlackIcons
            operationHash={address}
            textSize="body-s"
          />
        </div>
      </div>

      <div className={styles.actions}>
        <RButton
          className={styles.actionButton}
          iconLeft={<RIcon aria-hidden="true" name="arrow-long-down" />}
          onClick={() => onNavigate({ name: "deposit", back: home })}
          size="medium"
          tone="black"
        >
          Deposit
        </RButton>
        <RButton
          className={styles.actionButton}
          iconLeft={<RIcon aria-hidden="true" name="arrow-long-up" />}
          onClick={() => onNavigate({ name: "withdraw", back: home })}
          size="medium"
          tone="black"
          variant="secondary"
        >
          Withdraw
        </RButton>
      </div>

      <GasCreditsBlock onAddCredits={onAddCredits} />

      <section aria-label="Assets" className={styles.assets}>
        <div className={styles.assetsHeader}>
          <div className={styles.assetsTitle}>
            <RText size="body-m" weight="medium">
              Assets
            </RText>
            <RTooltip content={ASSETS_HINT} maxWidth={264}>
              <button
                aria-label={ASSETS_HINT}
                className={styles.assetsHint}
                type="button"
              >
                <RIcon aria-hidden="true" name="info-16" size="small" />
              </button>
            </RTooltip>
          </div>
          {portfolioUpdatedAt ? (
            <RText color="neutral-700" size="body-s">
              Updated {formatTime(portfolioUpdatedAt, { withSeconds: false })}
            </RText>
          ) : null}
        </div>
        {isLoading ? (
          <div className={styles.assetScroll}>
            {Array.from({ length: SKELETON_ROWS }, (_, index) => (
              <div className={styles.assetRow} key={index}>
                <RSkeleton className={styles.assetIcon} radius="pill" />
                <RSkeleton className={styles.assetRowSkeleton} />
              </div>
            ))}
          </div>
        ) : assets.length ? (
          <div className={styles.assetScroll}>
            {mainAssets.length ? (
              <ul className={styles.assetList}>
                {mainAssets.map((asset) => (
                  <li key={asset.tokenSlug}>
                    <AssetRow
                      asset={asset}
                      isValueHidden={isValueHidden}
                      onOpen={() =>
                        onNavigate({
                          name: "asset",
                          tokenSlug: asset.tokenSlug,
                        })
                      }
                    />
                  </li>
                ))}
              </ul>
            ) : null}
            {otherAssets.length ? (
              <OtherAssets assets={otherAssets} isValueHidden={isValueHidden} />
            ) : null}
          </div>
        ) : (
          <RText className={styles.empty} color="neutral-700" size="body-sm">
            No assets yet. Deposit to get started.
          </RText>
        )}
      </section>

      <div className={styles.footer}>
        <Link
          className={styles.footerLink}
          onClick={onClose}
          to={ROUTES.portfolioWallet}
        >
          <RIcon aria-hidden="true" name="settings" size="small" />
          Account settings
        </Link>
        <button className={styles.footerLink} onClick={onSignOut} type="button">
          <RIcon aria-hidden="true" name="sign-out" size="small" />
          Sign out of wallet
        </button>
      </div>
    </div>
  );
}

/**
 * Tokens the platform does not vouch for (API `listed: false`), folded under
 * "Other assets (N)"; opened, a warning, then their rows (Figma 8136:729)
 */
function OtherAssets({
  assets,
  isValueHidden,
}: {
  assets: WalletPanelAsset[];
  isValueHidden: boolean;
}) {
  const [isExpanded, setIsExpanded] = useState(false);
  const bodyId = useId();

  return (
    <section aria-label="Other assets" className={styles.otherAssets}>
      <div className={styles.otherHeader}>
        <RText size="body-sm" weight="medium">
          Other assets ({assets.length})
        </RText>
        <button
          aria-controls={bodyId}
          aria-expanded={isExpanded}
          className={styles.otherToggle}
          onClick={() => setIsExpanded((value) => !value)}
          type="button"
        >
          {isExpanded ? "Show less" : "Show more"}
          <RIcon
            aria-hidden="true"
            name={isExpanded ? "arrow-short-up" : "arrow-short-down"}
            size="small"
          />
        </button>
      </div>
      {isExpanded ? (
        <div id={bodyId}>
          <div className={clsx(styles.infoMessage, styles.warningMessage)}>
            <RIcon aria-hidden="true" name="info-circle" size="small" />
            <RText size="body-sm">{OTHER_ASSETS_WARNING}</RText>
          </div>
          <ul className={styles.assetList}>
            {assets.map((asset) => (
              <li key={asset.tokenSlug}>
                <AssetRow asset={asset} isValueHidden={isValueHidden} />
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}

function AssetRow({
  asset,
  isValueHidden,
  onOpen,
}: {
  asset: WalletPanelAsset;
  isValueHidden: boolean;
  /** Without it the row does not open (other assets) */
  onOpen?: () => void;
}) {
  const { metadata } = asset;
  const isOther = asset.kind === "other";

  return (
    // A div, so the Buy link is not inside a button: the symbol's button
    // stretches over the whole row (DynamicWalletPanel.module.css)
    <div className={clsx(styles.assetRow, !onOpen && styles.assetRowStatic)}>
      {isOther ? (
        // Its name and image are whatever the minter wrote: no icon
        <span
          aria-hidden="true"
          className={clsx(styles.assetIcon, styles.unknownIcon)}
        >
          ?
        </span>
      ) : (
        <AssetIcon
          assetSlug={asset.iconSlug}
          className={styles.assetIcon}
          size={32}
        />
      )}
      <span className={styles.assetMain}>
        <span className={styles.assetTitle}>
          {onOpen ? (
            <button className={styles.assetOpen} onClick={onOpen} type="button">
              <RText size="body-sm" weight="medium">
                {metadata.symbol}
              </RText>
            </button>
          ) : (
            <RText size="body-sm" weight="medium">
              {metadata.symbol}
            </RText>
          )}
          <AssetBadge asset={asset} />
          {asset.kind === "native" ? <BuyMvrkLink /> : null}
        </span>
        <RText color="neutral-700" size="body-s">
          {isOther
            ? `${metadata.name} · ${getTrimmedHash(metadata.address, {
                firstCharsCount: 6,
              })}`
            : metadata.name}
        </RText>
      </span>
      <span className={styles.assetAmounts}>
        <RText size="body-sm" weight="medium">
          {isValueHidden ? (
            HIDDEN_VALUE
          ) : (
            <Money tooltip={false}>{asset.balance}</Money>
          )}
        </RText>
        <RText color="neutral-700" size="body-s">
          {isValueHidden
            ? `$${HIDDEN_VALUE}`
            : hasPrice(asset) && asset.valueUsd
              ? // A tiny value keeps its digits: $0.00023, not $0.00
                `$${toFiatPrice(asset.valueUsd)}`
              : "No price"}
        </RText>
      </span>
    </div>
  );
}

const HIDDEN_PORTFOLIO_VALUE = "$*****";

/**
 * The value as Money shows it in fiat with every digit a "0", e.g.
 * "$00,000.00": as wide as the value (digits are tabular), without the real
 * amount on the page
 */
function toWidthPlaceholder(value: BigNumber.Value) {
  const formatted = toLocalFormat(value, {
    decimalPlaces: 2,
    roundingMode: BigNumber.ROUND_DOWN,
  });

  return `$${formatted.replace(/\d/g, "0")}`;
}
