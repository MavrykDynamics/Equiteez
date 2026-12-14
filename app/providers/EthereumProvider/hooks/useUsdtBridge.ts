import { useCallback, useRef, useState } from "react";
import { v4 as uuid } from "uuid";
import { useTransactionsContext } from "~/providers/TransactionsProvider/TransactionsProvider";
import {
  bridgeNetwork,
  withBridgeProgress,
  type BridgeTransaction,
} from "~/providers/TransactionsProvider/bridgeTransactions";
import { BigNumber } from "bignumber.js";
import { BaseError, type Address } from "viem";
import { useConfig } from "wagmi";
import { getAccount } from "wagmi/actions";

import { USDT_BRIDGE } from "~/consts/usdtBridge";
import { ETHEREUM_CHAIN } from "~/providers/EthereumProvider/ethereum.config";
import {
  BridgeConfirmationError,
  confirmUsdtBridgeTransaction,
  executeUsdtBridge,
  type UsdtBridgeProgress,
} from "~/contracts/usdtBridge.contract";
import { useWalletContext } from "~/providers/WalletProvider/wallet.provider";
import { MavrykChainId } from "~/lib/mavryk/types";
import { getActionAvailability } from "~/providers/WalletProvider/capabilities";
import { toCapabilityContext } from "~/providers/WalletProvider/useActionAvailability";

export type UsdtBridgeState = {
  operationId?: string;
  amount: string;
  recipient: string;
  sender: Address | null;
  progress?: UsdtBridgeProgress;
  isBusy: boolean;
  isConfirmationUnknown: boolean;
  error: string | null;
};

export function useUsdtBridge(refreshBalance: () => Promise<void>) {
  const config = useConfig();
  const {
    account: trackingAccount,
    session,
    publish,
  } = useTransactionsContext();
  const scopeRef = useRef(session);
  scopeRef.current = session;
  const executionBusyRef = useRef(false);
  const recordRef = useRef<BridgeTransaction | null>(null);
  const { getIdentity } = useWalletContext();
  const [state, setState] = useState<UsdtBridgeState | null>(null);
  const stateRef = useRef<UsdtBridgeState | null>(null);
  const stateSessionRef = useRef(session);
  const runIdRef = useRef(0);

  const updateState = useCallback(
    (next: UsdtBridgeState | null) => {
      stateSessionRef.current = session;
      stateRef.current = next;
      setState(next);
    },
    [session]
  );

  const run = useCallback(
    async (
      amount: BigNumber,
      recipient: string,
      pending?: UsdtBridgeProgress,
      onTrackDeposit?: (operationId: string) => void
    ) => {
      if (
        executionBusyRef.current ||
        !trackingAccount ||
        trackingAccount !== recipient
      )
        return;
      executionBusyRef.current = true;
      const runId = ++runIdRef.current;
      const next: UsdtBridgeState = {
        amount: amount.toFixed(),
        recipient,
        sender: pending
          ? (stateRef.current?.sender ?? null)
          : (getAccount(config).address ?? null),
        progress: pending,
        isBusy: true,
        isConfirmationUnknown: false,
        error: null,
      };
      let record: BridgeTransaction | null = pending ? recordRef.current : null;
      if (!record && next.sender) {
        record = {
          operationId: uuid(),
          account: recipient,
          network: bridgeNetwork,
          sender: next.sender,
          amount: amount.toFixed(),
          sourceToken: {
            address: USDT_BRIDGE.sourceToken.address,
            decimals: USDT_BRIDGE.sourceToken.decimals,
          },
          sequence: 0,
          sourceHashes: [],
          settlement: "unknown",
          verification: "local",
          isWidgetRequested: Boolean(onTrackDeposit),
        };
      }
      next.operationId = record?.operationId;
      recordRef.current = record;
      updateState(next);
      const onProgress = (progress: UsdtBridgeProgress) => {
        if (scopeRef.current !== session) return;
        next.progress = progress;
        if (record) {
          record = withBridgeProgress(record, progress);
          publish(record);
          if (runId === runIdRef.current) recordRef.current = record;
        }
        if (runId === runIdRef.current && scopeRef.current === session)
          updateState({ ...next });
      };

      try {
        // Opt-in popup presentation is registered before any broadcast publication.
        if (!pending && record) onTrackDeposit?.(record.operationId);
        if (pending) {
          await confirmUsdtBridgeTransaction(config, pending, onProgress);
          if (pending.step === "lock") return;
        }

        const account = next.sender;
        if (!account) throw new Error("Connect your Ethereum wallet.");
        const assertCurrentRun = () => {
          if (runId !== runIdRef.current || scopeRef.current !== session)
            throw new Error("The deposit flow was closed.");
        };
        const assertWallets = async () => {
          assertCurrentRun();
          const wallet = getAccount(config);
          if (
            !wallet.isConnected ||
            !wallet.connector ||
            wallet.address !== account
          )
            throw new Error(
              "Your Ethereum account changed. Reconnect and try again."
            );
          const [chainId, accounts] = await Promise.all([
            wallet.connector.getChainId(),
            wallet.connector.getAccounts(),
          ]);
          // The connected Mavryk wallet: Mavryk Wallet or email wallet
          const destination = getIdentity();
          assertCurrentRun();
          if (chainId !== USDT_BRIDGE.chainId)
            throw new Error(
              `Switch your Ethereum wallet to ${ETHEREUM_CHAIN.name}.`
            );
          if (accounts[0]?.toLowerCase() !== account.toLowerCase())
            throw new Error(
              "Your Ethereum account changed. Reconnect and try again."
            );
          if (destination?.address !== recipient)
            throw new Error(
              "Your Mavryk account changed. Reconnect and try again."
            );
          const availability = getActionAvailability(
            "bridge.deposit",
            toCapabilityContext(destination)
          );
          if (!availability.isAllowed) throw new Error(availability.reason);
          const isOnDestinationNetwork =
            destination.provider === "dynamic"
              ? destination.chainId === MavrykChainId.Basenet
              : destination.walletNetwork === USDT_BRIDGE.destinationNetwork;
          if (!isOnDestinationNetwork)
            throw new Error("Connect your Mavryk wallet on Basenet.");
        };

        await executeUsdtBridge({
          config,
          account,
          amount,
          recipient,
          assertWallets,
          onProgress,
        });
      } catch (error) {
        next.isConfirmationUnknown = error instanceof BridgeConfirmationError;
        next.error =
          error instanceof BaseError
            ? error.shortMessage
            : error instanceof Error
              ? error.message
              : "Unable to submit the USDT bridge request.";
        if (record) {
          record = {
            ...record,
            sequence: record.sequence + 1,
            verification: "unknown",
            executionError: next.error,
          };
          publish(record);
        }
      } finally {
        executionBusyRef.current = false;
        next.isBusy = false;
        if (runId === runIdRef.current && scopeRef.current === session)
          updateState({ ...next });
        if (scopeRef.current === session)
          void refreshBalance().catch(() =>
            console.warn("Ethereum balance refresh failed")
          );
      }
    },
    [
      config,
      getIdentity,
      refreshBalance,
      updateState,
      trackingAccount,
      session,
      publish,
    ]
  );

  const submit = useCallback(
    async (
      amount: BigNumber,
      recipient: string,
      onTrackDeposit?: (operationId: string) => void
    ) => {
      if (
        stateSessionRef.current === session &&
        stateRef.current?.isConfirmationUnknown
      )
        return;
      await run(amount, recipient, undefined, onTrackDeposit);
    },
    [run, session]
  );

  const checkConfirmation = useCallback(async () => {
    const current = stateRef.current;
    if (
      stateSessionRef.current !== session ||
      !current?.isConfirmationUnknown ||
      !current.progress?.hash
    )
      return;
    await run(
      new BigNumber(current.amount),
      current.recipient,
      current.progress
    );
  }, [run, session]);

  const reset = useCallback(() => {
    runIdRef.current += 1;
    recordRef.current = null;
    updateState(null);
  }, [updateState]);

  return {
    state:
      stateSessionRef.current === session &&
      state?.recipient === trackingAccount
        ? state
        : null,
    submit,
    checkConfirmation,
    reset,
  };
}
