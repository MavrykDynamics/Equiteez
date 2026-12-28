import type { Connector } from "wagmi";

/**
 * What RainbowKit attaches to the connectors it creates
 * (`connectorsForWallets`); the package does not export the type. Wallets
 * found through EIP-6963 have none, only their own `icon`.
 */
type RainbowKitDetails = {
  id: string;
  name: string;
  iconUrl?: string | (() => Promise<string>);
  iconBackground?: string;
  rdns?: string;
  installed?: boolean;
  groupName?: string;
  downloadUrls?: Partial<Record<string, string>>;
  qrCode?: { getUri?: (uri: string) => string };
  /** Second WalletConnect connector, with WalletConnect's own popup. */
  isWalletConnectModalConnector?: boolean;
};

export type EvmWalletOption = {
  id: string;
  name: string;
  icon?: string | (() => Promise<string>);
  iconBackground?: string;
  connector: Connector;
  isInstalled: boolean;
  /** False when the wallet has to be installed first. */
  isReady: boolean;
  /** Turns the WalletConnect URI into the QR code's; absent without one. */
  getQrUri?: (uri: string) => string;
  downloadUrl?: string;
};

export type EvmWalletGroup = {
  title: "Installed" | "Popular" | "More";
  wallets: EvmWalletOption[];
};

/** The design's "Popular" order; RainbowKit's own list sorts them otherwise. */
const popularOrder = ["metaMask", "coinbase", "walletConnect", "rabby"];
const getPopularRank = (id: string) => {
  const index = popularOrder.indexOf(id);
  return index === -1 ? popularOrder.length : index;
};
/** Shorter names of the design, by RainbowKit id. */
const shortNames: Partial<Record<string, string>> = { rabby: "Rabby" };

const getDetails = (connector: Connector) =>
  (connector as Connector & { rkDetails?: RainbowKitDetails }).rkDetails;

/**
 * Wallets of "Connect A Wallet", from the same connectors as RainbowKit's
 * modal: the browser's own wallets first, then RainbowKit's list without
 * those already installed.
 */
export function getEvmWalletGroups(
  connectors: readonly Connector[]
): EvmWalletGroup[] {
  const installed: EvmWalletOption[] = [];
  const popular: { rank: number; option: EvmWalletOption }[] = [];
  const more: EvmWalletOption[] = [];
  const installedIds = new Set(
    connectors
      .filter((connector) => !getDetails(connector))
      .map((connector) => connector.id)
  );

  for (const connector of connectors) {
    const details = getDetails(connector);
    if (!details) {
      installed.push({
        id: connector.uid,
        name: connector.name,
        icon: connector.icon?.trim(),
        connector,
        isInstalled: true,
        isReady: true,
      });
      continue;
    }
    if (
      details.isWalletConnectModalConnector ||
      (details.rdns && installedIds.has(details.rdns))
    )
      continue;
    const isCoinbase = details.id === "coinbase";
    const option: EvmWalletOption = {
      id: connector.uid,
      name: shortNames[details.id] ?? details.name,
      icon: details.iconUrl,
      iconBackground: details.iconBackground,
      connector,
      // Coinbase always says it is installed: it opens its own window.
      isInstalled: Boolean(details.installed) && !isCoinbase,
      isReady: details.installed ?? true,
      getQrUri: isCoinbase ? undefined : details.qrCode?.getUri,
      downloadUrl:
        details.downloadUrls?.browserExtension ??
        details.downloadUrls?.qrCode ??
        details.downloadUrls?.mobile,
    };
    if (option.isInstalled) installed.push(option);
    else if (details.groupName === "Recommended")
      popular.push({ rank: getPopularRank(details.id), option });
    else more.push(option);
  }

  popular.sort((a, b) => a.rank - b.rank);

  const groups: EvmWalletGroup[] = [
    { title: "Installed", wallets: installed },
    { title: "Popular", wallets: popular.map(({ option }) => option) },
    { title: "More", wallets: more },
  ];
  return groups.filter((group) => group.wallets.length > 0);
}
