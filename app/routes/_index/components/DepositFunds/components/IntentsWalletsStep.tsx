import type { ReactNode } from "react";

import CoinbaseLogo from "~/assets/redesign/deposit/wallets/coinbase.svg";
import MetaMaskLogo from "~/assets/redesign/deposit/wallets/metamask.svg";
import PhantomLogo from "~/assets/redesign/deposit/wallets/phantom.svg";
import WalletConnectLogo from "~/assets/redesign/deposit/wallets/walletconnect.svg";
import { RIcon } from "~/lib/atoms/RIcon";

import styles from "./IntentsWalletsStep.module.css";
import { MavrykWalletNotice } from "./MavrykWalletNotice";

type IntentsWalletsStepProps = {
  /** Equiteez (Mavryk) wallet that receives; null while not connected. */
  recipient: string | null;
  /** 1Click is off: only the direct bridge, sent from the EVM wallet. */
  isBridgeOnly?: boolean;
  isMavrykBusy: boolean;
  /** The EVM wallet is reconnecting or its connect modal is starting. */
  isWalletBusy: boolean;
  onConnectMavryk: () => Promise<void> | void;
  onConnectWallet: () => void;
  onSendExternal: () => void;
};

const walletLogos = [
  MetaMaskLogo,
  CoinbaseLogo,
  WalletConnectLogo,
  PhantomLogo,
];

function OptionCard({
  icon,
  title,
  chip,
  text,
  disabled,
  onClick,
}: {
  icon: ReactNode;
  title: string;
  chip?: ReactNode;
  text: string;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      className={styles.option}
      disabled={disabled}
      onClick={onClick}
      type="button"
    >
      {icon}
      <span className={styles.copy}>
        <span className={styles.title}>
          {title}
          {chip}
        </span>
        <span className={styles.text}>{text}</span>
      </span>
      <RIcon className={styles.chevron} name="arrow-short-right" />
    </button>
  );
}

/**
 * Step 1. Connect: send from a connected EVM wallet, or from anywhere else
 * to a deposit address. The Equiteez (Mavryk) wallet that receives is a
 * precondition of both.
 */
export function IntentsWalletsStep({
  recipient,
  isBridgeOnly = false,
  isMavrykBusy,
  isWalletBusy,
  onConnectMavryk,
  onConnectWallet,
  onSendExternal,
}: IntentsWalletsStepProps) {
  return (
    <div className={styles.options}>
      {!recipient && (
        <MavrykWalletNotice isBusy={isMavrykBusy} onConnect={onConnectMavryk} />
      )}
      <OptionCard
        chip={<span className={styles.chip}>Recommended</span>}
        disabled={!recipient || isWalletBusy}
        icon={
          <span aria-hidden="true" className={styles.logos}>
            {walletLogos.map((src) => (
              <img alt="" key={src} src={src} />
            ))}
          </span>
        }
        onClick={onConnectWallet}
        text="MetaMask, Coinbase, Phantom and more. Approve the transfer in one tap."
        title="Connect Wallet"
      />
      <OptionCard
        disabled={!recipient || isBridgeOnly}
        icon={
          <span aria-hidden="true" className={styles.qrIcon}>
            <RIcon name="qr-code" />
          </span>
        }
        onClick={onSendExternal}
        text={
          isBridgeOnly
            ? "Unavailable right now. Connect a wallet to deposit."
            : "From an exchange or any wallet, using an address or QR code. No connection needed."
        }
        title="Send From External Wallet"
      />
    </div>
  );
}
