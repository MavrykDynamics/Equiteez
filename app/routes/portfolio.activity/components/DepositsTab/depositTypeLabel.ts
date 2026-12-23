import type { TransferHistoryItemType } from "~/lib/apis/rwa/orders/orders.types";
import { toTitleCase } from "~/lib/utils/toTitleCase";

// Shared by the row and its details modal; a separate module avoids the
// row ↔ modal import cycle that breaks Vite SSR.
export function getTypeLabel(row: TransferHistoryItemType): string {
  if (row.type === "deposit" && row.chain_from && row.chain_from !== "mavryk")
    return "Bridge In";
  if (row.type === "withdrawal" && row.chain_to && row.chain_to !== "mavryk")
    return "Bridge Out";
  return row.type === "deposit" ? "Deposit" : "Withdraw";
}

/** "Mavryk", "Arbitrum Sepolia - Mavryk", or "-" when the API omits both chains */
export function formatTransferChains(row: TransferHistoryItemType): string {
  const chains = [row.chain_from, row.chain_to].filter(
    (chain): chain is string => Boolean(chain)
  );

  return [...new Set(chains)].map(toTitleCase).join(" - ") || "-";
}
