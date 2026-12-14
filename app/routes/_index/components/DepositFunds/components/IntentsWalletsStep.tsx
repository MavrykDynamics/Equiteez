import { RButton } from "~/lib/atoms/RButton";
import { REthereumWalletDropdown } from "~/lib/organisms/REthereumWalletDropdown";
import type { EthereumContext } from "~/providers/EthereumProvider/ethereum.provider.types";

import {
  AccountAvatar,
  ConnectedStatus,
  shortenHash,
  WalletAvatar,
  WalletCard,
} from "./DepositParts";
import styles from "./IntentsView.module.css";

type IntentsWalletsStepProps = {
  ethereumWallet: EthereumContext;
  /** Connector name of the external wallet, e.g. "MetaMask". */
  walletName: string | undefined;
  /** Connector logo of the external wallet, when it has one. */
  walletIcon?: string;
  recipient: string | null;
  /** What the connected EVM wallet holds ("Found balances on Base."). */
  holdingsHint?: string | null;
  /** 1Click is off: only the direct bridge, sent from the EVM wallet. */
  isBridgeOnly?: boolean;
  isMavrykBusy: boolean;
  onConnectMavryk: () => Promise<void> | void;
  onContinue: () => void;
};

/**
 * Step 1. Connect: the Mavryk (Equiteez) wallet that receives (required) and,
 * optionally, an EVM wallet to send from in one click. Any other wallet or
 * exchange can pay the deposit address instead.
 */
export function IntentsWalletsStep({
  ethereumWallet,
  walletName,
  walletIcon,
  recipient,
  holdingsHint,
  isBridgeOnly = false,
  isMavrykBusy,
  onConnectMavryk,
  onContinue,
}: IntentsWalletsStepProps) {
  const { userAddress, isConnecting, isReconnecting, signOut } = ethereumWallet;
  const isWalletBusy = isConnecting || isReconnecting;
  const isReady = Boolean(recipient);
  const hint = !recipient
    ? userAddress
      ? "Connect your Mavryk wallet to continue."
      : "Connect both wallets to get started."
    : !userAddress
      ? isBridgeOnly
        ? "Your Mavryk wallet is ready. Connect the wallet you're sending from."
        : "Your Mavryk wallet is ready. Connect the wallet you're sending from, or continue to pay from another network or an exchange."
      : holdingsHint;

  return (
    <div className={styles.step}>
      <section aria-label="Send from" className={styles.walletSection}>
        <span className={styles.sectionTitle}>Send from</span>
        {userAddress ? (
          <WalletCard
            action={
              <RButton
                disabled={isWalletBusy}
                onClick={signOut}
                size="medium"
                tone="black"
                variant="secondary"
              >
                Disconnect
              </RButton>
            }
            icon={<WalletAvatar src={walletIcon} />}
            label={
              <>
                {walletName ?? "External wallet"} <ConnectedStatus />
              </>
            }
            value={shortenHash(userAddress)}
          />
        ) : (
          <WalletCard
            action={
              <REthereumWalletDropdown
                className={styles.connectDropdown}
                triggerClassName={styles.connectTrigger}
              />
            }
            icon={<WalletAvatar />}
            label="Any Wallet"
            value={isWalletBusy ? "Connecting…" : "Not Connected"}
          />
        )}
      </section>

      <section aria-label="Deposit to" className={styles.walletSection}>
        <span className={styles.sectionTitle}>Deposit to</span>
        {recipient ? (
          <WalletCard
            icon={<AccountAvatar />}
            label={
              <>
                Your Mavryk Wallet <ConnectedStatus />
              </>
            }
            value={shortenHash(recipient)}
          />
        ) : (
          <WalletCard
            action={
              <RButton
                isLoading={isMavrykBusy}
                onClick={onConnectMavryk}
                size="medium"
                tone="black"
              >
                Connect Wallet
              </RButton>
            }
            icon={<WalletAvatar />}
            label="Your Mavryk Wallet"
            value="Not Connected"
          />
        )}
      </section>

      {hint && (
        <p className={styles.hint} data-align="center">
          {hint}
        </p>
      )}

      <RButton
        className={styles.primaryAction}
        disabled={!isReady}
        onClick={onContinue}
        size="large"
        tone="black"
      >
        Continue
      </RButton>
    </div>
  );
}
