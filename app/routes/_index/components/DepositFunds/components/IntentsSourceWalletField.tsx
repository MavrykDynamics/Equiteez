import { useEffect } from "react";

import { RButton } from "~/lib/atoms/RButton";
import type { IntentNetwork } from "~/lib/intents/intentNetworks";
import { useIntentWalletsContext } from "~/providers/IntentWalletsProvider/IntentWalletsProvider";

import {
  ConnectedStatus,
  shortenHash,
  WalletAvatar,
  WalletCard,
} from "./DepositParts";
import styles from "./IntentsView.module.css";

type IntentsSourceWalletFieldProps = {
  network: IntentNetwork;
  disabled?: boolean;
  onChooseWallet: () => void;
};

/**
 * "Send From" for Solana, NEAR, Aptos and Bitcoin: the network's own wallet,
 * optional (the deposit address can be paid from any wallet or exchange).
 * The EVM wallet is connected in the wallets step instead.
 */
export function IntentsSourceWalletField({
  network,
  disabled = false,
  onChooseWallet,
}: IntentsSourceWalletFieldProps) {
  const wallets = useIntentWalletsContext();
  const { family } = network;
  const isSupported = family !== "evm" && wallets.isSupported(family);
  const account = isSupported ? wallets.accounts[family] : undefined;
  const load = wallets.load;
  useEffect(() => {
    // Detect installed wallets as soon as the network is chosen.
    if (isSupported) load(family);
  }, [family, isSupported, load]);
  if (!isSupported) return null;
  const walletIcon = account
    ? wallets
        .getFamily(family)
        .wallets.find((wallet) => wallet.id === account.walletId)?.icon
    : undefined;

  return (
    <section aria-label="Send from" className={styles.walletSection}>
      <span className={styles.sectionTitle}>Send From</span>
      {account ? (
        <WalletCard
          action={
            <RButton
              disabled={disabled}
              onClick={() => void wallets.disconnect(family)}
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
              {account.walletName} <ConnectedStatus />
            </>
          }
          value={shortenHash(account.address)}
        />
      ) : (
        <WalletCard
          action={
            <RButton
              aria-label={`Connect a ${network.name} wallet`}
              disabled={disabled}
              onClick={onChooseWallet}
              size="medium"
              tone="black"
            >
              Connect Wallet
            </RButton>
          }
          icon={<WalletAvatar />}
          label={`${network.name} Wallet · optional`}
          value="Or pay from any wallet or exchange"
        />
      )}
    </section>
  );
}
