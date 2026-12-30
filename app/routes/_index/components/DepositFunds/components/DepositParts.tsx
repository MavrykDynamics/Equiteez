import { useRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import clsx from "clsx";

import MavrykTokenIcon from "~/icons/mvrkToken.svg";
import { CopyButton } from "~/lib/atoms/CopyButton";
import { RButton } from "~/lib/atoms/RButton";
import { RIcon } from "~/lib/atoms/RIcon";
import { RTokenIcon } from "~/lib/atoms/RTokenIcon";
import { RTooltip } from "~/lib/atoms/RTooltip/RTooltip";
import {
  getIntentNetworkIcon,
  getIntentTokenIcon,
} from "~/lib/intents/intentAssetIcon";
import type { IntentSourceOption } from "~/lib/intents/intentCatalog";

import styles from "./DepositParts.module.css";

/** Tooltip of the Fee rows. */
export const feeExplanation =
  "1Click's fee is included in the amount you receive. You pay the source network fee; forwarding to the bridge is sponsored.";

/** `0x1234…abcd`; short values are returned unchanged. */
export const shortenHash = (hash: string, first = 6, last = 4) =>
  hash.length > first + last + 1
    ? `${hash.slice(0, first)}…${hash.slice(-last)}`
    : hash;

/**
 * Full address with the middle in grey: the ends are what people compare. One
 * that needs two lines breaks in half, not before its last character.
 */
export function MaskedAddress({ address }: { address: string }) {
  const [first, last] = [5, 8];
  if (address.length <= first + last) return <>{address}</>;
  const half = Math.min(Math.ceil(address.length / 2), address.length - last);
  return (
    <span className={styles.address}>
      {address.slice(0, first)}
      <span className={styles.addressMiddle}>
        {address.slice(first, half)}
        <wbr />
        {address.slice(half, -last)}
      </span>
      {address.slice(-last)}
    </span>
  );
}

/** Copyable value: the full address, or `children` shown in its place. */
export function CopyableAddress({
  address,
  label,
  className,
  children,
}: {
  address: string;
  label: string;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <span className={clsx(styles.copyable, className)}>
      {children ?? <MaskedAddress address={address} />}
      <CopyButton
        aria-label={`Copy ${label} ${address}`}
        className={styles.copyButton}
        copiedChildren={<RIcon name="check" size="small" />}
        text={address}
        type="block"
      >
        <RIcon name="copy-16" size="small" />
      </CopyButton>
    </span>
  );
}

/**
 * Wallet row of the design: logo, the wallet's name over its full address,
 * and a small text action ("Change").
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

/** Small text action of a card, e.g. "Change". */
export function CardAction({
  children,
  ...props
}: Omit<ButtonHTMLAttributes<HTMLButtonElement>, "className" | "type">) {
  return (
    <button {...props} className={styles.cardAction} type="button">
      {children}
    </button>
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

/** Logo sizes of the design: 20px rows, 32px pills and lists, 36px summary. */
type TokenNetworkIconSize = "small" | "medium" | "large";

/** Token logo with its network's logo as a badge in the corner. */
export function TokenNetworkIcon({
  token,
  network,
  size = "medium",
}: {
  token: ReactNode;
  network?: ReactNode;
  size?: TokenNetworkIconSize;
}) {
  return (
    <span className={styles.tokenNetwork} data-size={size}>
      {token}
      {network && <span className={styles.networkBadge}>{network}</span>}
    </span>
  );
}

/** Logo of a source token with its network's badge. */
export function SourceTokenIcon({
  option,
  size,
}: {
  option: Pick<IntentSourceOption, "asset" | "network">;
  size?: TokenNetworkIconSize;
}) {
  const { asset, network } = option;
  return (
    <TokenNetworkIcon
      network={
        <RTokenIcon
          label={network.name}
          src={getIntentNetworkIcon(network.key)}
        />
      }
      size={size}
      token={
        <RTokenIcon
          label={asset.symbol}
          size="large"
          src={getIntentTokenIcon(asset.symbol, asset.coingeckoId)}
        />
      }
    />
  );
}

/** Logo of the token received, with the Mavryk badge. */
export function MavrykTokenNetworkIcon({
  symbol,
  size,
}: {
  symbol: string | undefined;
  size?: TokenNetworkIconSize;
}) {
  return (
    <TokenNetworkIcon
      network={<RTokenIcon label="Mavryk" src={MavrykTokenIcon} />}
      size={size}
      token={
        <RTokenIcon
          label={symbol ?? "?"}
          size="large"
          src={getIntentTokenIcon(symbol)}
        />
      }
    />
  );
}

/** Label/value row inside a `<dl>`. */
export function DetailRow({
  label,
  hint,
  children,
}: {
  label: ReactNode;
  /** Explanation behind an info icon next to the label. */
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className={styles.detailRow}>
      <dt>
        {label}
        {hint && (
          <RTooltip content={hint} maxWidth={260}>
            <button
              aria-label={`${typeof label === "string" ? `${label}. ` : ""}${hint}`}
              className={styles.infoButton}
              type="button"
            >
              <RIcon name="info" size="small" />
            </button>
          </RTooltip>
        )}
      </dt>
      <dd>{children}</dd>
    </div>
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

/** "BNB Smart Chain" with the network's logo. */
export function NetworkValue({ name, icon }: { name: string; icon?: string }) {
  return (
    <ValueWithIcon
      icon={
        <RTokenIcon className={styles.networkIcon} label={name} src={icon} />
      }
    >
      {name}
    </ValueWithIcon>
  );
}

/** Mavryk, where every deposit arrives. */
export function MavrykNetworkValue() {
  return <NetworkValue icon={MavrykTokenIcon} name="Mavryk" />;
}

/** "Arrives in ~15 sec" · "How It Works", under an amount or an address. */
export function ArrivalRow({
  arrival,
  explanation,
}: {
  arrival: string;
  /** Paragraphs separated by blank lines; none before a token is picked. */
  explanation?: string;
}) {
  const infoRef = useRef<HTMLSpanElement>(null);
  return (
    <div className={styles.arrivalRow}>
      <span className={styles.arrival}>
        <RIcon name="clock" size="small" />
        {arrival}
      </span>
      {explanation && (
        <RTooltip
          anchorRef={infoRef}
          className={styles.howItWorksTooltip}
          content={explanation}
          isPortal
          maxWidth={260}
        >
          <button
            aria-label={`How it works. ${explanation}`}
            className={styles.howItWorks}
            type="button"
          >
            How It Works
            <span className={styles.howItWorksIcon} ref={infoRef}>
              <RIcon name="info" size="small" />
            </span>
          </button>
        </RTooltip>
      )}
    </div>
  );
}

/** Full-width disabled button with a spinner and what is happening. */
export function BusyButton({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <RButton
      className={clsx(styles.busy, className)}
      disabled
      iconLeft={<RIcon isSpinning name="loading" size="small" />}
      size="medium"
      tone="black"
    >
      {children}
    </RButton>
  );
}

/** Service that carries the deposit: 1Click, or our own bridge. */
export function PoweredBy({ isBridge = false }: { isBridge?: boolean }) {
  return (
    <p className={styles.poweredBy}>
      Powered by <span>{isBridge ? "mBridge" : "NEAR Intents"}</span>
    </p>
  );
}

/** Wallet glyph of the wallet cards and the balance slot. */
export function WalletGlyph({
  label,
  size = 16,
}: {
  label?: string;
  size?: 14 | 16 | 24;
}) {
  return (
    <RIcon
      className={styles.walletGlyph}
      data-size={size}
      name="wallet-16"
      size={size === 24 ? "medium" : "small"}
      title={label}
    />
  );
}
