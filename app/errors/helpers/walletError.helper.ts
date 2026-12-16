import {
  ContractMethod,
  OpKind,
  SendParams,
  MavrykOperationError,
  MavrykToolkit,
  TransferParams,
  Wallet,
} from "@mavrykdynamics/taquito";
import {
  EstimatedBatchCall,
  EstimatedOperation,
  InsufficientMvrk,
  WalletErrorPayload,
} from "../error.type";
import { isWalletOperationError } from "../error";
import { DEFAULT_WALLET_ERROR } from "../consts/error.const";
import { CONTRACT_ERROR_CODES } from "../consts/walletErrorCodes";
import { SPECIFIC_CONTRACT_ERROR_CODES } from "../consts/customWalletErrorCodes";
import { walletErrorPayload } from "../error.schema";
import { toSentenceCase } from "~/lib/utils/toSentenceCase";

/**
 * checks is it's wallet error and is yes - gets the error info by that specific code
 * @param e Error instance
 * @param skipValidation temporary solution to show error message by code when estimation operation is off
 * @returns {Message, description} object which contains info from error code
 */
export const getContractErrorMessage = (
  e: unknown,
  skipValidation = false
): WalletErrorPayload => {
  const isTezosError = skipValidation ? true : isWalletOperationError(e);
  if (isTezosError) {
    const error = e as MavrykOperationError;
    const errorCode = Number(error.message)
      ? Number(error.message)
      : error.message
        ? error.message
        : null;

    const isNumberKey = typeof errorCode === "number";
    let _error: WalletErrorPayload = DEFAULT_WALLET_ERROR;

    if (errorCode !== null) {
      if (isNumberKey) {
        _error = { ..._error, ...CONTRACT_ERROR_CODES.get(errorCode) };
      } else {
        _error = { ..._error, ...SPECIFIC_CONTRACT_ERROR_CODES.get(errorCode) };
      }
    }

    _error = { ..._error, description: toSentenceCase(_error.description) };

    return _error;
  }

  return DEFAULT_WALLET_ERROR;
};

/**
 * estimates the operation before the actual contract call
 * @param tezosOperation instance of contact method
 * @param args optional params like ({gas: , mumav. amount} etc) which are used in ".send(SendParams)" method
 * @returns estimation info with OR without error
 */
export const estimateExecution = async (
  tezos: MavrykToolkit | null,
  tezosOperation: ContractMethod<Wallet>,
  args: Partial<SendParams> | undefined
): Promise<EstimatedOperation> => {
  const defaultEstimatedOperation: EstimatedOperation = {
    gasLimit: 0,
    minimalFeeMumav: 0,
    storageLimit: 0,
    suggestedFeeMumav: 0,
    burnFeeMumav: 0,
    totalCost: 0,
    usingBaseFeeMumav: 0,
  };

  try {
    if (!tezos) throw new Error("Tezos toolkit is null");
    const estimatedOperation = await tezos?.estimate.transfer(
      tezosOperation.toTransferParams(args)
    );
    return { ...defaultEstimatedOperation, ...estimatedOperation };
  } catch (e) {
    return {
      ...defaultEstimatedOperation,
      error: getContractErrorMessage(e),
    };
  }
};

/**
 * estimates the operations before the actual contract calls
 * @param tezosOperation instance of contact method inside array
 * @param tezosBatchOperation
 * @returns estimation info with OR without error
 */
/**
 * The node's "balance_too_low" for an implicit account (mv...): the sender
 * cannot pay a fee or the storage burn. A contract's own balance is not MVRK
 * the user can top up, so it is left to the generic error.
 */
export const getInsufficientMvrk = (
  error: unknown
): InsufficientMvrk | undefined => {
  if (!(error instanceof MavrykOperationError)) return undefined;

  for (const item of error.errors) {
    const { id, contract, balance, amount } = item as {
      id?: string;
      contract?: unknown;
      balance?: unknown;
      amount?: unknown;
    };

    if (
      id?.endsWith(".contract.balance_too_low") &&
      typeof contract === "string" &&
      /^mv[1-3]/.test(contract) &&
      typeof balance === "string" &&
      typeof amount === "string"
    ) {
      return { balanceMumav: balance, requiredMumav: amount };
    }
  }

  return undefined;
};

export const estimateBatchOperation = async (
  tezos: MavrykToolkit | null,
  tezosBatchOperation: (TransferParams & { kind: OpKind.TRANSACTION })[]
): Promise<EstimatedBatchCall> => {
  const defaultEstimatedBatchCalls: EstimatedBatchCall = {
    totalGasLimit: 0,
    totalCost: 0,
    totalMinimalFeeMutez: 0,
    totalSuggestedFeeMutez: 0,
  };
  try {
    if (!tezos) throw new Error("Tezos toolkit is null");
    const batchOpEstimate = await tezos?.estimate.batch(tezosBatchOperation);
    //We want to keep these data points for the future. We will need
    // them for some of the estimate ops we are doing

    const estimatedBatchCalls = batchOpEstimate.reduce(
      (acc: EstimatedBatchCall, estimateData) => {
        acc.batchOperations?.push(estimateData);
        acc.totalGasLimit += estimateData.gasLimit;
        acc.totalCost += estimateData.totalCost;
        acc.totalMinimalFeeMutez += estimateData.minimalFeeMumav;
        acc.totalSuggestedFeeMutez += estimateData.suggestedFeeMumav;
        return acc;
      },
      // Each estimate is kept: callers sum fees and storage burn from them
      { ...defaultEstimatedBatchCalls, batchOperations: [] }
    );

    return estimatedBatchCalls;
  } catch (e) {
    return {
      ...defaultEstimatedBatchCalls,
      error: getContractErrorMessage(e),
      insufficientMvrk: getInsufficientMvrk(e),
    };
  }
};
/**
 *
 * @param error in most cases it would be object to check data returned by "getContractErrorMessage"
 * @returns boolean
 */
export const isContractErrorPayload = (
  error: unknown
): error is WalletErrorPayload => {
  return walletErrorPayload.safeParse(error).success;
};
