/* eslint-disable no-useless-catch */
import {
  MavrykToolkit,
  OpKind,
  type TransferParams,
} from "@mavrykdynamics/taquito";
import type { BigNumber } from "bignumber.js";
import {
  getEstimationBatchResult,
  sendContractBatchOperation,
} from "~/errors/helpers/estimateAction.helper";

import { toNatString } from "~/lib/utils/formaters";
import type { ContractActionLifecycleCallbacks } from "./actions.type";
import { sendAndConfirmBatch } from "./execution";
import { hasActiveOperator } from "./operators";
import { buildOrderPayload, type OrderPayloadParams } from "./orderbookPayload";
import { BatchOperationKindType } from "./types";

export type OrderbookBuyParams = {
  tezos: MavrykToolkit;
  orderbookContractAddress: string;
  quoteTokenAddress: string;
  quoteTokenId: BigNumber.Value;
} & OrderPayloadParams &
  ContractActionLifecycleCallbacks;

type OrderbookCancelOrderParams = {
  tezos: MavrykToolkit;
  orderbookContractAddress: string;
  orderId: BigNumber.Value;
  orderType: string;
} & ContractActionLifecycleCallbacks;

type OrderbookProcessRefundParams = OrderbookCancelOrderParams;

export type OrderbookSellParams = Omit<
  OrderbookBuyParams,
  "quoteTokenAddress" | "quoteTokenId"
> & {
  rwaTokenAddress: string;
  rwaTokenId: BigNumber.Value;
};

const assertAddress = (value: string, label: string) => {
  if (!value || typeof value !== "string") {
    throw new Error(`${label} is required`);
  }
};

type WalletContract = Awaited<ReturnType<MavrykToolkit["wallet"]["at"]>>;

/**
 * The order, wrapped in a temporary operator grant only when the orderbook
 * has none: an existing (persistent) grant is used as is and never removed.
 */
async function withOperatorGrant({
  tokenContract,
  owner,
  operator,
  tokenId,
  order,
}: {
  tokenContract: WalletContract;
  owner: string;
  operator: string;
  tokenId: string;
  order: TransferParams;
}): Promise<BatchOperationKindType> {
  const hasGrant = await hasActiveOperator(tokenContract, {
    owner,
    operator,
    tokenId,
  });

  if (hasGrant) return [{ kind: OpKind.TRANSACTION, ...order }];

  const grant = { owner, operator, token_id: tokenId };
  const addOperator = tokenContract.methodsObject["update_operators"]([
    { add_operator: grant },
  ]).toTransferParams();
  const removeOperator = tokenContract.methodsObject["update_operators"]([
    { remove_operator: grant },
  ]).toTransferParams();

  return [
    { kind: OpKind.TRANSACTION, ...addOperator },
    { kind: OpKind.TRANSACTION, ...order },
    { kind: OpKind.TRANSACTION, ...removeOperator },
  ];
}

export async function orderbookBuyBatch({
  tezos,
  orderbookContractAddress,
  quoteTokenAddress,
  quoteTokenId,
  rwaTokenAmount,
  pricePerRwaToken,
  currency,
  orderExpiry,
  isMarketOrder,
  baseTokenDecimals,
  tickSizeAtoms,
  quantityTickSizeAtoms,
  minRwaTokenAmount,
  minQuoteValue,
}: OrderbookBuyParams) {
  try {
    assertAddress(orderbookContractAddress, "Orderbook contract address");
    assertAddress(quoteTokenAddress, "Quote token address");

    const sender = await tezos.wallet.pkh();

    const orderbookContract = await tezos.wallet.at(orderbookContractAddress);
    const quoteTokenContract = await tezos.wallet.at(quoteTokenAddress);
    const operatorTokenId = toNatString(quoteTokenId, "Quote token ID");
    const orderPayload = buildOrderPayload({
      rwaTokenAmount,
      pricePerRwaToken,
      currency,
      orderExpiry,
      isMarketOrder,
      baseTokenDecimals,
      tickSizeAtoms,
      quantityTickSizeAtoms,
      minRwaTokenAmount,
      minQuoteValue,
    });

    const buyOrder = orderbookContract.methodsObject["placeBuyOrder"]([
      orderPayload,
    ]).toTransferParams();

    return await withOperatorGrant({
      tokenContract: quoteTokenContract,
      owner: sender,
      operator: orderbookContractAddress,
      tokenId: operatorTokenId,
      order: buyOrder,
    });
  } catch (e: unknown) {
    throw e;
  }
}

export async function orderbookBuy(params: OrderbookBuyParams) {
  try {
    const batchArr = await orderbookBuyBatch(params);

    await sendContractBatchOperation(params.tezos, batchArr, {
      onTransactionConfirmed: params.onTransactionConfirmed,
      onTransactionSubmitted: params.onTransactionSubmitted,
      execution: params.execution,
    });
  } catch (e: unknown) {
    throw e;
  }
}

export async function orderbookSellBatch({
  tezos,
  orderbookContractAddress,
  rwaTokenAddress,
  rwaTokenId,
  rwaTokenAmount,
  pricePerRwaToken,
  currency,
  orderExpiry,
  isMarketOrder,
  baseTokenDecimals,
  tickSizeAtoms,
  quantityTickSizeAtoms,
  minRwaTokenAmount,
  minQuoteValue,
}: OrderbookSellParams) {
  try {
    assertAddress(orderbookContractAddress, "Orderbook contract address");
    assertAddress(rwaTokenAddress, "RWA token address");

    const sender = await tezos.wallet.pkh();

    const orderbookContract = await tezos.wallet.at(orderbookContractAddress);
    const tokenContact = await tezos.wallet.at(rwaTokenAddress);
    const operatorTokenId = toNatString(rwaTokenId, "RWA token ID");
    const orderPayload = buildOrderPayload({
      rwaTokenAmount,
      pricePerRwaToken,
      currency,
      orderExpiry,
      isMarketOrder,
      baseTokenDecimals,
      tickSizeAtoms,
      quantityTickSizeAtoms,
      minRwaTokenAmount,
      minQuoteValue,
    });

    const sellOrder = orderbookContract.methodsObject["placeSellOrder"]([
      orderPayload,
    ]).toTransferParams();

    return await withOperatorGrant({
      tokenContract: tokenContact,
      owner: sender,
      operator: orderbookContractAddress,
      tokenId: operatorTokenId,
      order: sellOrder,
    });
  } catch (e: unknown) {
    throw e;
  }
}

export async function orderbookSell(params: OrderbookSellParams) {
  try {
    const batchArr = await orderbookSellBatch(params);

    await sendContractBatchOperation(params.tezos, batchArr, {
      onTransactionConfirmed: params.onTransactionConfirmed,
      onTransactionSubmitted: params.onTransactionSubmitted,
      execution: params.execution,
    });
  } catch (e: unknown) {
    throw e;
  }
}

export async function orderbookCancelOrder({
  tezos,
  orderbookContractAddress,
  orderId,
  orderType,
  ...callbacks
}: OrderbookCancelOrderParams) {
  const orderbookContract = await tezos.wallet.at(orderbookContractAddress);
  const cancel = orderbookContract.methodsObject
    .cancelOrders([
      {
        orderId: toNatString(orderId, "Order ID"),
        orderType,
      },
    ])
    .toTransferParams();

  await sendAndConfirmBatch(
    tezos,
    [{ kind: OpKind.TRANSACTION, ...cancel }],
    callbacks
  );
}

export async function orderbookProcessRefund({
  tezos,
  orderbookContractAddress,
  orderId,
  orderType,
  ...callbacks
}: OrderbookProcessRefundParams) {
  assertAddress(orderbookContractAddress, "Orderbook contract address");

  const orderbookContract = await tezos.wallet.at(orderbookContractAddress);
  const refund = orderbookContract.methodsObject
    .processRefund([
      {
        orderId: toNatString(orderId, "Order ID"),
        orderType,
      },
    ])
    .toTransferParams();

  await sendAndConfirmBatch(
    tezos,
    [{ kind: OpKind.TRANSACTION, ...refund }],
    callbacks
  );
}

// Estimation functions

export async function orderbookBuyEstimation(params: OrderbookBuyParams) {
  try {
    const batchArr = await orderbookBuyBatch(params);

    return await getEstimationBatchResult(params.tezos, batchArr);
  } catch (e: unknown) {
    throw e;
  }
}

export async function orderbookSellEstimation(params: OrderbookSellParams) {
  try {
    const batchArr = await orderbookSellBatch(params);

    return await getEstimationBatchResult(params.tezos, batchArr);
  } catch (e: unknown) {
    throw e;
  }
}
