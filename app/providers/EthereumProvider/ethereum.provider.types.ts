import type { BigNumber } from "bignumber.js";
import type { Address } from "viem";

import type { AssetMetadataBase } from "~/lib/metadata";
import type { useUsdtBridge } from "./hooks/useUsdtBridge";

export type EthereumBalanceStatus =
  | "disconnected"
  | "wrongNetwork"
  | "loading"
  | "error"
  | "ready";

export type EthereumContext = {
  userAddress: Address | null;
  chainId: number | null;
  isConnected: boolean;
  /** A network switch or disconnect is running (connecting is RainbowKit's modal). */
  isConnecting: boolean;
  isReconnecting: boolean;
  isWrongNetwork: boolean;
  error: string | null;
  tokenMetadata: AssetMetadataBase;
  tokenBalance: BigNumber | undefined;
  balanceStatus: EthereumBalanceStatus;
  /** Opens the RainbowKit connect modal; does nothing while connected. */
  connect: () => void;
  signOut: () => Promise<void>;
  switchNetwork: () => Promise<void>;
  refreshBalance: () => Promise<void>;
  bridge: ReturnType<typeof useUsdtBridge>;
  /** Clears `error` and ignores the result of a switch or disconnect still running. */
  resetError: () => void;
};
