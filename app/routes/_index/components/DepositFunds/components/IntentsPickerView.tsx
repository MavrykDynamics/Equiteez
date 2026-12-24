import { useEffect } from "react";

import { RTokenIcon } from "~/lib/atoms/RTokenIcon";
import {
  RSelectList,
  type RSelectListSection,
} from "~/lib/organisms/RSelectList";
import type { IntentsDepositController } from "~/hooks/useIntentsDeposit";
import { useIntentWalletsContext } from "~/providers/IntentWalletsProvider/IntentWalletsProvider";
import { RAlert } from "~/templates/Alert/RAlert";

import { DepositModalHeader } from "./DepositParts";
import styles from "./IntentsPickerView.module.css";

export type IntentsPickerKind = "wallet";

type IntentsPickerViewProps = {
  kind: IntentsPickerKind;
  deposit: IntentsDepositController;
  onDone: () => void;
  onClose: () => void;
};

/**
 * Wallets of the selected non-EVM network. Installed ones connect; others
 * open their install page. Connecting is optional: the deposit address can
 * be paid from any wallet.
 */
function IntentsWalletPicker({
  deposit,
  onDone,
  onClose,
}: Omit<IntentsPickerViewProps, "kind">) {
  const wallets = useIntentWalletsContext();
  const network = deposit.network;
  const family =
    network && network.family !== "evm" && wallets.isSupported(network.family)
      ? network.family
      : null;
  const state = family ? wallets.getFamily(family) : null;
  const load = wallets.load;
  useEffect(() => {
    if (family) load(family);
  }, [family, load]);
  const options = state?.wallets ?? [];
  const sections: RSelectListSection[] = [
    {
      id: "installed",
      title: "Detected in this browser",
      items: options
        .filter((wallet) => wallet.isInstalled)
        .map((wallet) => ({
          id: wallet.id,
          icon: (
            <RTokenIcon label={wallet.name} size="large" src={wallet.icon} />
          ),
          title: wallet.name,
          subtitle:
            wallets.connecting === `${family}:${wallet.id}`
              ? "Confirm in your wallet…"
              : "Connect",
          disabled: Boolean(wallets.connecting),
        })),
    },
    {
      id: "install",
      title: "Not installed",
      items: options
        .filter((wallet) => !wallet.isInstalled && wallet.installUrl)
        .map((wallet) => ({
          id: wallet.id,
          icon: (
            <RTokenIcon label={wallet.name} size="large" src={wallet.icon} />
          ),
          title: wallet.name,
          subtitle: "Get it, then reload this page",
        })),
    },
  ];

  const handleSelect = async (id: string) => {
    const wallet = options.find((item) => item.id === id);
    if (!family || !wallet) return;
    if (!wallet.isInstalled) {
      if (wallet.installUrl)
        window.open(wallet.installUrl, "_blank", "noopener,noreferrer");
      return;
    }
    if (await wallets.connect(family, wallet.id)) onDone();
  };

  return (
    <div className={styles.screen}>
      <DepositModalHeader
        onBack={onDone}
        onClose={onClose}
        title={
          network ? `Connect a ${network.name} wallet` : "Connect a wallet"
        }
      />
      <RSelectList
        emptyText={
          state?.status === "loading" || state?.status === "idle"
            ? "Looking for wallets…"
            : (state?.error ??
              `No ${network?.name ?? ""} wallet found. You can still pay from any wallet or exchange.`)
        }
        label="Wallets"
        onSelect={(id) => void handleSelect(id)}
        searchPlaceholder="Search wallet"
        sections={sections}
      />
      {wallets.connectError && (
        <RAlert header="Wallet not connected" role="alert" type="error">
          {wallets.connectError}
        </RAlert>
      )}
    </div>
  );
}

/**
 * Wallet picker of a non-EVM network; replaces the modal content as in the
 * design. Tokens (with their network) are picked in the Send card instead.
 */
export function IntentsPickerView(props: IntentsPickerViewProps) {
  return <IntentsWalletPicker {...props} />;
}
