import {
  createContext,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { RainbowKitProvider } from "@rainbow-me/rainbowkit";
import { WagmiProvider, useAccount } from "wagmi";

import {
  createEthereumConfig,
  ETHEREUM_APP_NAME,
  ETHEREUM_CHAIN,
} from "./ethereum.config";
import type { EthereumContext } from "./ethereum.provider.types";
import { ETHEREUM_WALLET_THEME_CSS } from "./ethereum.theme";
import { useEthereumDepositAsset } from "./hooks/useEthereumDepositAsset";
import { useEthereumWalletActions } from "./hooks/useEthereumWalletActions";
import { useUsdtBridge } from "./hooks/useUsdtBridge";

export const ethereumContext = createContext<EthereumContext | undefined>(
  undefined
);

const ETHEREUM_APP_INFO = { appName: ETHEREUM_APP_NAME };

/**
 * EVM wallets: wagmi with RainbowKit's connect modal. No `initialChain`, so a
 * wallet keeps its network when it is one of ours; deposit flows ask for the
 * network they need.
 */
export function EthereumProvider({ children }: { children: ReactNode }) {
  const [config] = useState(createEthereumConfig);

  return (
    <WagmiProvider config={config}>
      {/* theme={null}: the theme is the <style> below, with no wrapper element */}
      <RainbowKitProvider
        appInfo={ETHEREUM_APP_INFO}
        locale="en-US"
        modalSize="compact"
        theme={null}
      >
        <style
          // Static theme from our tokens; no user input.
          dangerouslySetInnerHTML={{ __html: ETHEREUM_WALLET_THEME_CSS }}
        />
        <EthereumStateProvider>{children}</EthereumStateProvider>
      </RainbowKitProvider>
    </WagmiProvider>
  );
}

function EthereumStateProvider({ children }: { children: ReactNode }) {
  const {
    address,
    chainId,
    connector: activeConnector,
    isConnected,
    isReconnecting,
  } = useAccount();
  const { connect, signOut, switchNetwork, resetError, isPending, error } =
    useEthereumWalletActions(isConnected, activeConnector, chainId);
  const isWrongNetwork = isConnected && chainId !== ETHEREUM_CHAIN.id;
  const depositAsset = useEthereumDepositAsset(
    address,
    isConnected,
    isWrongNetwork
  );
  const bridge = useUsdtBridge(depositAsset.refreshBalance);

  const value = useMemo<EthereumContext>(
    () => ({
      userAddress: isConnected ? (address ?? null) : null,
      chainId: chainId ?? null,
      isConnected,
      isConnecting: isPending,
      isReconnecting,
      isWrongNetwork,
      error,
      ...depositAsset,
      bridge,
      connect,
      signOut,
      switchNetwork,
      resetError,
    }),
    [
      address,
      chainId,
      connect,
      depositAsset,
      bridge,
      error,
      isConnected,
      isPending,
      isReconnecting,
      isWrongNetwork,
      signOut,
      switchNetwork,
      resetError,
    ]
  );

  return (
    <ethereumContext.Provider value={value}>
      {children}
    </ethereumContext.Provider>
  );
}

export function useEthereumContext() {
  const context = useContext(ethereumContext);
  if (!context)
    throw new Error("ethereumContext should be used within EthereumProvider");
  return context;
}
