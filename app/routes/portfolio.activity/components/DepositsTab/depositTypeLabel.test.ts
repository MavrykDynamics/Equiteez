import { expect, it } from "vitest";

import type { TransferHistoryItemType } from "~/lib/apis/rwa/orders/orders.types";

import { formatTransferChains } from "./depositTypeLabel";

const row = (chains: Partial<TransferHistoryItemType>) =>
  ({ type: "deposit", ...chains }) as TransferHistoryItemType;

it("shows one chain for a same-chain transfer and both for a bridge leg", () => {
  expect(
    formatTransferChains(row({ chain_from: "mavryk", chain_to: "mavryk" }))
  ).toBe("Mavryk");
  expect(
    formatTransferChains(row({ chain_from: "ethereum", chain_to: "mavryk" }))
  ).toBe("Ethereum - Mavryk");
});

it("shows the known chain, or a dash when the API omits both", () => {
  expect(formatTransferChains(row({ chain_to: "mavryk" }))).toBe("Mavryk");
  expect(formatTransferChains(row({}))).toBe("-");
});

it("splits chain names on underscores into capitalised words", () => {
  expect(
    formatTransferChains(
      row({ chain_from: "arbitrum_sepolia", chain_to: "mavryk" })
    )
  ).toBe("Arbitrum Sepolia - Mavryk");
});
