import { useEffect, useMemo, useState } from "react";
import { BigNumber } from "bignumber.js";

import { RButton } from "~/lib/atoms/RButton";
import { RTokenIcon } from "~/lib/atoms/RTokenIcon";
import {
  RSelectList,
  type RSelectListSection,
} from "~/lib/organisms/RSelectList";
import type { IntentsDepositController } from "~/hooks/useIntentsDeposit";
import {
  getIntentNetworkIcon,
  getIntentTokenIcon,
} from "~/lib/intents/intentAssetIcon";
import type { IntentSourceOption } from "~/lib/intents/intentCatalog";
import {
  groupIntentNetworks,
  type IntentNetworkGroup,
} from "~/lib/intents/intentGroups";
import {
  filterFundedGroups,
  filterHeldOptions,
  getFundedSymbols,
  getPreferredOption,
  hasFundedResult,
  isHoldingsScanEmpty,
  isScanningHoldings,
} from "~/lib/intents/intentHoldings";
import { useIntentSourceBalance } from "~/providers/EthereumProvider/hooks/useIntentSourceBalance";
import { useIntentWalletsContext } from "~/providers/IntentWalletsProvider/IntentWalletsProvider";
import { RAlert } from "~/templates/Alert/RAlert";

import { DepositModalHeader, shortenHash } from "./DepositParts";
import { getIntentTokenSubtitle, getIntentTokenTitle } from "./intentPickers";
import styles from "./IntentsPickerView.module.css";

export type IntentsPickerKind = "network" | "token" | "wallet";

type IntentsPickerViewProps = {
  kind: IntentsPickerKind;
  deposit: IntentsDepositController;
  onDone: () => void;
  onClose: () => void;
};

export const formatTokenBalance = (balance: BigNumber) =>
  balance.decimalPlaces(4, BigNumber.ROUND_DOWN).toFormat();

/** Balance in the connected EVM wallet; per row, cached by React Query. */
function TokenBalance({
  option,
  owner,
}: {
  option: IntentSourceOption;
  owner: string | null;
}) {
  const { balance, status } = useIntentSourceBalance(option, owner);
  return (
    <>
      {status === "ready" && balance
        ? formatTokenBalance(balance)
        : status === "loading"
          ? "…"
          : "—"}
    </>
  );
}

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

/** Network, token or wallet picker; replaces the modal content as in the design. */
export function IntentsPickerView(props: IntentsPickerViewProps) {
  return props.kind === "wallet" ? (
    <IntentsWalletPicker {...props} />
  ) : (
    <IntentsAssetPicker {...props} />
  );
}

/**
 * Network or token picker. With a connected wallet that holds some of the
 * assets, only held (or unreadable) networks and tokens are listed until the
 * user shows them all: paying from another wallet or an exchange stays open.
 * Networks whose wallet connects later (Solana, NEAR, Aptos, Bitcoin) are
 * always listed.
 */
function IntentsAssetPicker({
  kind,
  deposit,
  onDone,
  onClose,
}: IntentsPickerViewProps) {
  const { catalog, selected, sourceWallet, selectAsset, holdings } = deposit;
  const [isShowingAll, setIsShowingAll] = useState(false);
  const groups = useMemo(
    () => groupIntentNetworks(catalog.options),
    [catalog.options]
  );
  const selectedNetwork = selected?.network.key;
  const isNetworkPicker = kind === "network";
  // Assets the filter decides on: EVM ones for networks (the EVM wallet is
  // connected up front), the selected network's for tokens.
  const scope = useMemo(
    () =>
      catalog.options.filter((option) =>
        isNetworkPicker
          ? option.network.family === "evm"
          : option.network.key === selectedNetwork
      ),
    [catalog.options, isNetworkPicker, selectedNetwork]
  );
  const canFilter = hasFundedResult(holdings, scope);
  const isFiltering = canFilter && !isShowingAll;
  const isScanning = isScanningHoldings(holdings, scope);
  const isScanEmpty = isHoldingsScanEmpty(holdings, scope);
  const walletLabel = deposit.walletAddress
    ? shortenHash(deposit.walletAddress)
    : "your wallet";

  const sections = useMemo<RSelectListSection[]>(() => {
    if (kind === "network") {
      const toItem = (
        { network, symbols, options }: IntentNetworkGroup,
        isEvm: boolean
      ) => {
        // Non-EVM networks are never hidden; a scanned wallet still shows
        // what it holds there.
        const funded = isEvm ? [] : getFundedSymbols(options, holdings);
        const shown = funded.length ? funded : symbols;
        return {
          id: network.key,
          icon: (
            <RTokenIcon
              label={network.name}
              size="large"
              src={getIntentNetworkIcon(network.key)}
            />
          ),
          title: network.name,
          subtitle: shown.join(", "),
          keywords: [...symbols, network.key],
          isSelected: network.key === selectedNetwork,
        };
      };
      const evmGroups = groups.filter(
        (group) => group.network.family === "evm"
      );
      return [
        {
          id: "evm",
          title: isFiltering
            ? `EVM networks with balance in ${walletLabel}`
            : "EVM networks · send from a connected wallet or any wallet",
          items: (isFiltering
            ? filterFundedGroups(evmGroups, holdings)
            : evmGroups
          ).map((group) => toItem(group, true)),
        },
        {
          id: "other",
          title: "Other networks · send from their wallet or any exchange",
          items: groups
            .filter((group) => group.network.family !== "evm")
            .map((group) => toItem(group, false)),
        },
      ];
    }

    const options = isFiltering ? filterHeldOptions(scope, holdings) : scope;
    // Balances of the wallet that sends on this network, when connected.
    const owner = sourceWallet ?? null;
    return [
      {
        id: "tokens",
        title: selected
          ? isFiltering
            ? `With balance on ${selected.network.name}`
            : `On ${selected.network.name}`
          : undefined,
        items: options.map((option) => {
          const title = getIntentTokenTitle(option, scope);
          return {
            id: option.assetId,
            icon: (
              <RTokenIcon
                label={option.asset.symbol}
                size="large"
                src={getIntentTokenIcon(
                  option.asset.symbol,
                  option.asset.coingeckoId
                )}
              />
            ),
            title,
            subtitle: getIntentTokenSubtitle(option),
            keywords: [option.asset.symbol, option.asset.contractAddress ?? ""],
            value: owner ? (
              <TokenBalance option={option} owner={owner} />
            ) : undefined,
            isSelected: option.assetId === selected?.assetId,
          };
        }),
      },
    ];
  }, [
    groups,
    holdings,
    isFiltering,
    kind,
    scope,
    selected,
    selectedNetwork,
    sourceWallet,
    walletLabel,
  ]);

  const handleSelect = (id: string) => {
    if (kind === "network") {
      const group = groups.find((item) => item.network.key === id);
      // Start from an asset the wallet holds on that network.
      const option = group && getPreferredOption(group.options, holdings);
      if (option && id !== selectedNetwork) selectAsset(option.assetId);
    } else if (id !== selected?.assetId) selectAsset(id);
    onDone();
  };

  const subject = isNetworkPicker ? "networks" : "tokens";
  const hint = isScanning
    ? "Checking your balances…"
    : isScanEmpty
      ? isNetworkPicker
        ? `No supported assets found in ${walletLabel}. You can still pay from another wallet or an exchange.`
        : `Your wallet holds none of these tokens on ${selected?.network.name ?? "this network"}. You can still pay from another wallet or an exchange.`
      : null;

  return (
    <div className={styles.screen}>
      <DepositModalHeader
        onBack={onDone}
        onClose={onClose}
        title={isNetworkPicker ? "Select network" : "Select token"}
      />
      {hint && (
        <p aria-live="polite" className={styles.hint}>
          {hint}
        </p>
      )}
      <RSelectList
        emptyText={
          isNetworkPicker
            ? "No network matches your search."
            : "No token matches your search."
        }
        label={isNetworkPicker ? "Networks" : "Tokens"}
        onSelect={handleSelect}
        searchPlaceholder={isNetworkPicker ? "Search network" : "Search token"}
        sections={sections}
      />
      {canFilter && (
        <RButton
          className={styles.toggle}
          onClick={() => setIsShowingAll((current) => !current)}
          size="small"
          tone="black"
          variant="secondary"
        >
          {isShowingAll
            ? `Only ${subject} with balance`
            : `Show all ${subject}`}
        </RButton>
      )}
    </div>
  );
}
