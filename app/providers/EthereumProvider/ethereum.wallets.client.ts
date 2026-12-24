import { connectorsForWallets } from "@rainbow-me/rainbowkit";
import {
  coinbaseWallet,
  injectedWallet,
  metaMaskWallet,
  rabbyWallet,
  rainbowWallet,
  trustWallet,
  walletConnectWallet,
} from "@rainbow-me/rainbowkit/wallets";
import type { CreateConnectorFn } from "wagmi";

/**
 * Wallets in the RainbowKit modal; browser wallets announced over EIP-6963 are
 * listed under "Installed" on top of these. Browser only (`.client`): the
 * wallets read `window` when created, and the server build must not include
 * them (Wrangler's esbuild 0.17 panics on their `navigator?.` checks).
 */
export function createEthereumWalletConnectors({
  appName,
  projectId,
}: {
  appName: string;
  /** WalletConnect Cloud project. */
  projectId: string;
}): CreateConnectorFn[] {
  const { origin } = window.location;
  return connectorsForWallets(
    [
      {
        groupName: "Recommended",
        wallets: [
          metaMaskWallet,
          rabbyWallet,
          coinbaseWallet,
          walletConnectWallet,
        ],
      },
      {
        groupName: "Other",
        wallets: [rainbowWallet, trustWallet, injectedWallet],
      },
    ],
    {
      appName,
      appDescription: `Connect your Ethereum wallet to ${appName}`,
      appUrl: origin,
      appIcon: `${origin}/logo-180.png`,
      projectId,
    }
  );
}
