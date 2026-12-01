import type {
  LaunchpadBuyItemType,
  TransactionHistoryItemType,
} from "~/lib/apis/rwa/orders/orders.types";
import { getOrderDetails } from "~/routes/trade.$address/components/AssetTabs/OpenOrdersTab/OrderItem";

// Shared by the row and its details modal, like DepositsTab/depositTypeLabel

export const isLaunchpadBuy = (
  transaction: TransactionHistoryItemType
): transaction is LaunchpadBuyItemType => transaction.type === "primary_buy";

/** "Buy" / "Sell"; a launchpad purchase is a buy */
export function getTransactionSide(transaction: TransactionHistoryItemType) {
  const side = isLaunchpadBuy(transaction)
    ? "Buy"
    : getOrderDetails(transaction.type).side;

  return { side, isBuy: side.toLowerCase() === "buy" };
}

/** The trading pair of an order; a launchpad purchase has none */
export const getTransactionInteraction = (
  transaction: TransactionHistoryItemType,
  assetSymbol: string
) => (isLaunchpadBuy(transaction) ? "Launchpad" : `${assetSymbol}/USDT`);
