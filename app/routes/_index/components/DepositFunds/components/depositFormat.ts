import { BigNumber } from "bignumber.js";

import { fromRawAmount } from "~/lib/intents/intentCatalog";
import { formatTimeEstimate } from "~/lib/intents/intentQuote";

/** "~35 sec" / "~4 min"; null when 1Click gave no estimate. */
export const formatArrivalEstimate = (seconds: number | null | undefined) =>
  formatTimeEstimate(seconds)?.replace(/ s$/, " sec") ?? null;

/** Exact amount with at least two decimals: "5,000.00", "0.1234". */
export const formatDepositAmount = (value: BigNumber) =>
  value.toFormat(Math.max(2, value.decimalPlaces() ?? 0));

export const formatRawDepositAmount = (raw: string, decimals: number) =>
  formatDepositAmount(fromRawAmount(raw, decimals));

/** Amount shown after "≈": cents are enough above 1, and never rounded up. */
export const formatEstimatedAmount = (value: BigNumber) =>
  value.gte(1)
    ? value.toFormat(2, BigNumber.ROUND_DOWN)
    : formatDepositAmount(value.decimalPlaces(6, BigNumber.ROUND_DOWN));

/** Price of one source token: "0.99999", "138.06". */
export const formatDepositRate = (rate: BigNumber) =>
  rate.gte(10)
    ? rate.toFormat(2, BigNumber.ROUND_DOWN)
    : rate.gte(1)
      ? rate.toFormat(4, BigNumber.ROUND_DOWN)
      : rate.precision(5, BigNumber.ROUND_DOWN).toFormat();

/** Users know Tether's cross-chain USDT0 as USDT. */
export const getSettlementName = (symbol: string) =>
  symbol === "USDT0" ? "USDT" : symbol;

type HowItWorksParams = {
  isBridge: boolean;
  /** What is sent, e.g. "5,000.00 USDC"; the token alone before an amount. */
  sent: string;
  networkName: string;
  /** What 1Click delivers to the bridge, e.g. "USDT0". */
  settlementSymbol?: string;
  destinationSymbol: string;
};

/** "How It Works" text; paragraphs are separated by blank lines. */
export const getHowItWorks = ({
  isBridge,
  sent,
  networkName,
  settlementSymbol = "USDT",
  destinationSymbol,
}: HowItWorksParams) =>
  (isBridge
    ? [
        `mBridge locks your ${sent} on ${networkName} and issues the same amount as ${destinationSymbol} on Mavryk, directly into your Equiteez wallet.`,
        "Equiteez charges no additional fees. You only pay the network fee in your wallet.",
      ]
    : [
        `1Click converts your ${sent} on ${networkName} into ${getSettlementName(settlementSymbol)} via NEAR Intents, where market makers compete to offer the best rate.`,
        `mBridge then transfers the funds to Mavryk as ${destinationSymbol}, directly into your Equiteez wallet.`,
        "Equiteez charges no additional fees. If the exchange rate moves beyond the permitted limit, your funds are automatically refunded.",
      ]
  ).join("\n\n");
