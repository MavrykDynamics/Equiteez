import { Link } from "@remix-run/react";
import clsx from "clsx";

import { ROUTES } from "~/consts";
import Money from "~/lib/atoms/Money";
import { RButton } from "~/lib/atoms/RButton";
import { RIcon } from "~/lib/atoms/RIcon";
import { RSkeleton } from "~/lib/atoms/RSkeleton";
import { RTooltip } from "~/lib/atoms/RTooltip";
import { RText } from "~/lib/atoms/RTypography/RText";
import { toFiatPrice } from "~/lib/formaters/formaters";
import { formatTime } from "~/lib/utils/date";
import { usePortfolioContext } from "~/providers/PortfolioProvider/portfolio.provider";
import { AssetIcon } from "~/templates/AssetIcon";

import type { WalletPanelView } from "./DynamicWalletPanel";
import {
  AddressWithActions,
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

const ASSETS_HINT =
  "All assets shown are strictly those held in your on-chain wallet. It does not include assets and stables held in orders.";

type HomeViewProps = {
  address: string;
  isValueHidden: boolean;
  onClose: () => void;
  onNavigate: (view: WalletPanelView) => void;
  onSignOut: () => void;
  onToggleValueHidden: () => void;
};

export function HomeView({
  address,
  isValueHidden,
  onClose,
  onNavigate,
  onSignOut,
  onToggleValueHidden,
}: HomeViewProps) {
  const { portfolio, wallet, isPortfolioLoading, portfolioUpdatedAt } =
    usePortfolioContext();
  const { assets, isLoading } = useWalletPanelAssets();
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
              <span className={styles.portfolioValue}>
                {isValueHidden ? (
                  "$******"
                ) : (
                  <>
                    $
                    <Money fiat tooltip={false}>
                      {totalValue}
                    </Money>
                  </>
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
          <AddressWithActions address={address}>
            <RText className={styles.fullAddress} size="body-s">
              {address}
            </RText>
          </AddressWithActions>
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
          <ul className={clsx(styles.assetList, styles.assetScroll)}>
            {assets.map((asset) => (
              <li key={asset.tokenSlug}>
                <AssetRow
                  asset={asset}
                  isValueHidden={isValueHidden}
                  onOpen={() =>
                    onNavigate({ name: "asset", tokenSlug: asset.tokenSlug })
                  }
                />
              </li>
            ))}
          </ul>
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
          Wallet settings
        </Link>
        <button className={styles.footerLink} onClick={onSignOut} type="button">
          <RIcon aria-hidden="true" name="sign-out" size="small" />
          Sign out of wallet
        </button>
      </div>
    </div>
  );
}

function AssetRow({
  asset,
  isValueHidden,
  onOpen,
}: {
  asset: WalletPanelAsset;
  isValueHidden: boolean;
  onOpen: () => void;
}) {
  const { metadata } = asset;

  return (
    // A div, so the Buy link is not inside a button: the symbol's button
    // stretches over the whole row (DynamicWalletPanel.module.css)
    <div className={styles.assetRow}>
      <AssetIcon
        assetSlug={asset.iconSlug}
        className={styles.assetIcon}
        size={32}
      />
      <span className={styles.assetMain}>
        <span className={styles.assetTitle}>
          <button className={styles.assetOpen} onClick={onOpen} type="button">
            <RText size="body-sm" weight="medium">
              {metadata.symbol}
            </RText>
          </button>
          <AssetBadge kind={asset.kind} />
          {asset.kind === "native" ? <BuyMvrkLink /> : null}
        </span>
        <RText color="neutral-700" size="body-s">
          {metadata.name}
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
