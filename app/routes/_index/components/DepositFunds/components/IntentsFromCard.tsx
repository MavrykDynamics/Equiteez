import { useEffect } from "react";

import type { IntentNetwork } from "~/lib/intents/intentNetworks";
import type { EthereumContext } from "~/providers/EthereumProvider/ethereum.provider.types";
import { useIntentWalletsContext } from "~/providers/IntentWalletsProvider/IntentWalletsProvider";

import {
  CardAction,
  MaskedAddress,
  WalletAvatar,
  WalletCard,
} from "./DepositParts";
import styles from "./IntentsView.module.css";

type IntentsFromCardProps = {
  /** Network of the picked token; the EVM wallet is shown without one. */
  network: IntentNetwork | undefined;
  ethereumWallet: Pick<EthereumContext, "userAddress">;
  /** Connector name of the EVM wallet, e.g. "MetaMask". */
  walletName: string | undefined;
  walletIcon?: string;
  disabled?: boolean;
  /** Opens "Connect A Wallet" for the EVM wallet. */
  onChangeWallet: () => void;
  /** Opens the wallet picker of the picked non-EVM network. */
  onChooseWallet: () => void;
};

/**
 * "From": the wallet that sends. EVM tokens are sent by the wallet connected
 * in step 1. Solana, NEAR, Aptos and Bitcoin tokens by the network's own
 * wallet, which stays optional: the deposit address can be paid from any
 * wallet or exchange.
 */
export function IntentsFromCard({
  network,
  ethereumWallet,
  walletName,
  walletIcon,
  disabled = false,
  onChangeWallet,
  onChooseWallet,
}: IntentsFromCardProps) {
  const wallets = useIntentWalletsContext();
  const family = network?.family ?? "evm";
  const nativeFamily =
    family !== "evm" && wallets.isSupported(family) ? family : null;
  const load = wallets.load;
  useEffect(() => {
    // Detect installed wallets as soon as the network is chosen.
    if (nativeFamily) load(nativeFamily);
  }, [nativeFamily, load]);

  let card;
  if (family === "evm")
    card = ethereumWallet.userAddress ? (
      <WalletCard
        action={
          <CardAction disabled={disabled} onClick={onChangeWallet}>
            Change
          </CardAction>
        }
        icon={<WalletAvatar src={walletIcon} />}
        label={walletName ?? "Your wallet"}
        value={<MaskedAddress address={ethereumWallet.userAddress} />}
      />
    ) : (
      <WalletCard
        action={
          <CardAction disabled={disabled} onClick={onChangeWallet}>
            Connect
          </CardAction>
        }
        icon={<WalletAvatar />}
        label="No Wallet Connected"
        value="Connect the wallet you're sending from."
      />
    );
  else if (nativeFamily) {
    const account = wallets.accounts[nativeFamily];
    card = account ? (
      <WalletCard
        action={
          <CardAction
            disabled={disabled}
            onClick={() => void wallets.disconnect(nativeFamily)}
          >
            Disconnect
          </CardAction>
        }
        icon={
          <WalletAvatar
            src={
              wallets
                .getFamily(nativeFamily)
                .wallets.find((wallet) => wallet.id === account.walletId)?.icon
            }
          />
        }
        label={account.walletName}
        value={<MaskedAddress address={account.address} />}
      />
    ) : (
      <WalletCard
        action={
          <CardAction
            aria-label={`Connect a ${network?.name} wallet`}
            disabled={disabled}
            onClick={onChooseWallet}
          >
            Connect
          </CardAction>
        }
        icon={<WalletAvatar />}
        label={`${network?.name} Wallet`}
        value="Optional. You can also pay from any wallet or exchange."
      />
    );
  } else
    card = (
      <WalletCard
        icon={<WalletAvatar />}
        label="Any Wallet Or Exchange"
        value="You'll get a deposit address to pay."
      />
    );

  return (
    <section aria-label="From" className={styles.field}>
      <span className={styles.fieldLabel}>From</span>
      {card}
    </section>
  );
}
