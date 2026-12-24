import { useId, useState, type ReactNode } from "react";
import clsx from "clsx";

import WalletBalanceIcon from "~/icons/wallet-balance.svg";
import { CopyButton } from "~/lib/atoms/CopyButton";
import { RIcon } from "~/lib/atoms/RIcon";
import { RHeading } from "~/lib/atoms/RTypography/RHeading";

import styles from "./DepositParts.module.css";

/** Tooltip of the Fee rows. */
export const feeExplanation =
  "1Click's fee is included in the amount you receive. You pay the source network fee; forwarding to the bridge is sponsored.";

/** `0x1234…abcd`; short values are returned unchanged. */
export const shortenHash = (hash: string, first = 6, last = 4) =>
  hash.length > first + last + 1
    ? `${hash.slice(0, first)}…${hash.slice(-last)}`
    : hash;

type DepositModalHeaderProps = {
  title: ReactNode;
  onClose: () => void;
  onBack?: () => void;
  isBackDisabled?: boolean;
};

/** Back (optional) · centered title · close, as in every deposit screen. */
export function DepositModalHeader({
  title,
  onClose,
  onBack,
  isBackDisabled = false,
}: DepositModalHeaderProps) {
  return (
    <div className={styles.header}>
      {onBack ? (
        <button
          aria-label="Back"
          className={styles.headerButton}
          disabled={isBackDisabled}
          onClick={onBack}
          type="button"
        >
          <RIcon name="arrow-long-left" size="medium" />
        </button>
      ) : (
        <span aria-hidden="true" />
      )}
      <RHeading as="h2" className={styles.headerTitle} size="h6">
        {title}
      </RHeading>
      <button
        aria-label="Close deposit funds"
        className={styles.headerButton}
        onClick={onClose}
        type="button"
      >
        <RIcon name="close" size="medium" />
      </button>
    </div>
  );
}

/** Gradient avatar standing in for the Equiteez (Mavryk) account. */
export function AccountAvatar({
  size = "large",
}: {
  size?: "large" | "xlarge";
}) {
  return <span aria-hidden="true" className={styles.avatar} data-size={size} />;
}

/** Green dot + "Connected". */
export function ConnectedStatus() {
  return (
    <span className={styles.connected}>
      <span aria-hidden="true" className={styles.connectedDot} />
      Connected
    </span>
  );
}

/** Copyable value, shown shortened unless `isFull` (amounts, memos). */
export function CopyableAddress({
  address,
  label,
  className,
  isFull = false,
}: {
  address: string;
  label: string;
  className?: string;
  isFull?: boolean;
}) {
  return (
    <span className={clsx(styles.copyable, className)}>
      <span>{isFull ? address : shortenHash(address)}</span>
      <CopyButton
        aria-label={`Copy ${label} ${address}`}
        className={styles.copyButton}
        text={address}
        type="block"
      >
        <RIcon name="copy" size="small" />
      </CopyButton>
    </span>
  );
}

type RouteParty = {
  icon: ReactNode;
  label: ReactNode;
  value: ReactNode;
};

/** Two parties joined by an arrow: "MetaMask 0x12…ab → Mavryk Wallet mv1…". */
export function RouteCard({
  from,
  to,
  className,
}: {
  from: RouteParty;
  to: RouteParty;
  className?: string;
}) {
  const party = ({ icon, label, value }: RouteParty) => (
    <div className={styles.routeParty}>
      {icon}
      <span className={styles.routeCopy}>
        <span className={styles.routeLabel}>{label}</span>
        <span className={styles.routeValue}>{value}</span>
      </span>
    </div>
  );
  return (
    <div className={clsx(styles.routeCard, className)}>
      {party(from)}
      <RIcon
        aria-hidden="true"
        className={styles.routeArrow}
        name="arrow-short-right"
        size="small"
      />
      {party(to)}
    </div>
  );
}

/**
 * Wallet row of the design: icon, a small label ("MetaMask • Connected") over
 * the value (address or "Not Connected"), and an optional action.
 */
export function WalletCard({
  icon,
  label,
  value,
  action,
}: {
  icon: ReactNode;
  label: ReactNode;
  value: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className={styles.walletCard}>
      {icon}
      <span className={styles.walletCopy}>
        <span className={styles.walletLabel}>{label}</span>
        <span className={styles.walletValue}>{value}</span>
      </span>
      {action}
    </div>
  );
}

/** A wallet's logo when known, else the generic wallet glyph. */
export function WalletAvatar({ src }: { src?: string }) {
  return (
    <span aria-hidden="true" className={styles.walletAvatar}>
      {src ? (
        <img alt="" className={styles.walletAvatarImage} src={src} />
      ) : (
        <WalletGlyph />
      )}
    </span>
  );
}

/** Token logo with its network's logo as a badge, as in the token picker. */
export function TokenNetworkIcon({
  token,
  network,
}: {
  token: ReactNode;
  network?: ReactNode;
}) {
  return (
    <span className={styles.tokenNetwork}>
      {token}
      {network && <span className={styles.networkBadge}>{network}</span>}
    </span>
  );
}

/** Label/value row inside a `<dl>`. */
export function DetailRow({
  label,
  children,
}: {
  label: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className={styles.detailRow}>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/**
 * Review Deposit card: the summary rows always, the rest behind
 * "Show Details" (collapsed by default, as in the design).
 */
export function ReviewCard({
  label,
  summary,
  details,
}: {
  label: string;
  /** `DetailRow`s shown at all times (You Send, Minimum Received). */
  summary: ReactNode;
  /** `DetailRow`s behind the toggle. */
  details: ReactNode;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const detailsId = useId();
  return (
    <section aria-label={label} className={styles.reviewCard}>
      <dl className={styles.reviewRows}>{summary}</dl>
      <hr className={styles.reviewDivider} />
      {isOpen && (
        <dl className={styles.reviewRows} id={detailsId}>
          {details}
        </dl>
      )}
      <button
        aria-controls={detailsId}
        aria-expanded={isOpen}
        className={styles.reviewToggle}
        onClick={() => setIsOpen((value) => !value)}
        type="button"
      >
        {isOpen ? "Hide Details" : "Show Details"}
        <RIcon
          name={isOpen ? "arrow-short-up" : "arrow-short-down"}
          size="small"
        />
      </button>
    </section>
  );
}

/** Value with a small trailing token/network icon, as in the summary rows. */
export function ValueWithIcon({
  children,
  icon,
}: {
  children: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <span className={styles.valueWithIcon}>
      {children}
      {icon}
    </span>
  );
}

/** Three animated dots: the design's in-progress indicator. */
export function DotsLoader({ className }: { className?: string }) {
  return (
    <span aria-hidden="true" className={clsx(styles.dots, className)}>
      <span />
      <span />
      <span />
    </span>
  );
}

/** 16px wallet glyph used by the wallet cards and the balance slot. */
export function WalletGlyph({ label }: { label?: string }) {
  return (
    <img
      alt={label ?? ""}
      aria-hidden={label ? undefined : true}
      height={16}
      src={WalletBalanceIcon}
      width={16}
    />
  );
}
