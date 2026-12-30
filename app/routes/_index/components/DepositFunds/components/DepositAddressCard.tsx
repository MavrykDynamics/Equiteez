import type { ReactNode } from "react";
import QRCode from "react-qr-code";

import { CopyableAddress } from "./DepositParts";
import styles from "./DepositAddressCard.module.css";

type DepositAddressCardProps = {
  address: string;
  /** "Your USDC deposit address on BNB Smart Chain". */
  label: ReactNode;
  /** Accessible name of the QR code. */
  qrLabel: string;
  /** What the copy button copies, e.g. "deposit address". */
  copyLabel: string;
  /** Logo over the middle of the QR code. */
  logo?: ReactNode;
  /** Anything else the payment needs, e.g. a memo. */
  children?: ReactNode;
};

/** QR code next to the full address it holds. */
export function DepositAddressCard({
  address,
  label,
  qrLabel,
  copyLabel,
  logo,
  children,
}: DepositAddressCardProps) {
  return (
    <div className={styles.card}>
      <div className={styles.qr}>
        <QRCode
          aria-label={qrLabel}
          // The logo covers the middle; "H" keeps the code readable.
          level={logo ? "H" : "M"}
          role="img"
          size={112}
          value={address}
        />
        {logo && <span className={styles.logo}>{logo}</span>}
      </div>
      <div className={styles.copy}>
        <span className={styles.label}>{label}</span>
        <CopyableAddress
          address={address}
          className={styles.address}
          label={copyLabel}
        />
        {children}
      </div>
    </div>
  );
}

/** Second value to send with the address, in the same style. */
export function DepositAddressExtra({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <>
      <span className={styles.label} data-extra>
        {label}
      </span>
      <span className={styles.address}>{children}</span>
    </>
  );
}
