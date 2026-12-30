import ArbitrumLogo from "~/assets/redesign/deposit/networks/RArbitrumNetwork.svg";
import AvalancheLogo from "~/assets/redesign/deposit/networks/RAvalancheNetwork.svg";
import BaseLogo from "~/assets/redesign/deposit/networks/RBaseNetwork.svg";
import BscLogo from "~/assets/redesign/deposit/networks/RBscNetwork.svg";
import GnosisLogo from "~/assets/redesign/deposit/networks/RGnosisNetwork.svg";
import OptimismLogo from "~/assets/redesign/deposit/networks/ROptimismNetwork.svg";
import PolygonLogo from "~/assets/redesign/deposit/networks/RPolygonNetwork.svg";
import BitcoinLogo from "~/assets/redesign/deposit/tokens/RBitcoinToken.svg";
import DaiLogo from "~/assets/redesign/deposit/tokens/RDaiToken.svg";
import EthereumLogo from "~/assets/redesign/deposit/tokens/REthereumToken.svg";
import NearLogo from "~/assets/redesign/deposit/tokens/RNearToken.svg";
import SolanaLogo from "~/assets/redesign/deposit/tokens/RSolanaToken.svg";
import UsdcLogo from "~/assets/redesign/deposit/tokens/RUsdcToken.svg";
import UsdtLogo from "~/assets/redesign/deposit/tokens/RUsdtToken.svg";
import { INTENT_BRIDGE_NETWORK } from "~/lib/intents/intentNetworks";

/**
 * Logos available in the app for 1Click source networks and tokens. Metadata
 * carries no icon URLs, only a `coingeckoId` hint; anything not listed here
 * renders the lettered `RTokenIcon` fallback.
 */
const networkIcons: Partial<Record<string, string>> = {
  eth: EthereumLogo,
  arb: ArbitrumLogo,
  [INTENT_BRIDGE_NETWORK.key]: ArbitrumLogo,
  avax: AvalancheLogo,
  base: BaseLogo,
  bsc: BscLogo,
  btc: BitcoinLogo,
  gnosis: GnosisLogo,
  near: NearLogo,
  op: OptimismLogo,
  pol: PolygonLogo,
  sol: SolanaLogo,
};

const coingeckoIcons: Partial<Record<string, string>> = {
  ethereum: EthereumLogo,
  weth: EthereumLogo,
  tether: UsdtLogo,
  usdt0: UsdtLogo,
  "usd-coin": UsdcLogo,
  bitcoin: BitcoinLogo,
  "wrapped-bitcoin": BitcoinLogo,
  solana: SolanaLogo,
  near: NearLogo,
  "wrapped-near": NearLogo,
  dai: DaiLogo,
  binancecoin: BscLogo,
  arbitrum: ArbitrumLogo,
  optimism: OptimismLogo,
  "avalanche-2": AvalancheLogo,
  "polygon-ecosystem-token": PolygonLogo,
  gnosis: GnosisLogo,
};

const symbolIcons: Partial<Record<string, string>> = {
  ETH: EthereumLogo,
  WETH: EthereumLogo,
  USDT: UsdtLogo,
  USDC: UsdcLogo,
};

// Wrapped/bridged variants (USDT0, wUSDT) share the base logo.
const normalizeSymbol = (symbol: string) => {
  const upper = symbol.trim().toUpperCase();
  return upper.includes("USDT") ? "USDT" : upper;
};

export const getIntentNetworkIcon = (network: string | undefined) =>
  network ? networkIcons[network] : undefined;

export const getIntentTokenIcon = (
  symbol: string | undefined,
  coingeckoId?: string | null
) =>
  (coingeckoId ? coingeckoIcons[coingeckoId] : undefined) ??
  (symbol ? symbolIcons[normalizeSymbol(symbol)] : undefined);
