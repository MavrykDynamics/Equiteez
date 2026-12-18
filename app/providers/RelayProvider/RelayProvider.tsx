/**
 * Gasless (relay) actions of the signed-in wallet: submits signed permits,
 * tracks them until they settle, also after a reload, and refreshes balances
 * and orders. Uses MVRK-paid actions' wallet, never their executor.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
} from "react";
import { useLocation } from "@remix-run/react";
import { useQueryClient } from "@tanstack/react-query";
import { v4 as uuid } from "uuid";
import {
  assertPermitCurrent,
  type PermitRuntime,
  type PermitScope,
  type signPreparedPermit,
} from "~/contracts/permit";
import { useGasPayment } from "~/providers/GasPaymentProvider/GasPaymentProvider";
import { useWalletContext } from "~/providers/WalletProvider/wallet.provider";
import { useUserContext } from "~/providers/UserProvider/user.provider";
import { useToasterContext } from "~/providers/ToasterProvider/toaster.provider";
import { useNotificationsContext } from "~/providers/NotificationsProvider/NotificationsProvider";
import type { NotifierChannelHandler } from "~/providers/NotificationsProvider/notifications.provider.types";
import { useNotifierEvent } from "~/providers/NotificationsProvider/hooks/useNotifierEvent";
import {
  NotifierChannel,
  NotifierConnectionStatus,
  NotifierWalletEvent,
} from "~/providers/NotificationsProvider/notifications.const";
import { fetchRelayConfig } from "~/lib/apis/rwa/relay/relay";
import { rwaApiUrl } from "~/lib/apis/rwa/config";
import {
  FreshnessSource,
  useFreshQueryInvalidation,
} from "~/lib/apis/rwa/freshness";
import { createPermitWallet } from "~/lib/relay/permitWallet";
import { toPermitDeadline } from "~/contracts/permitCodec";
import { forcedUpdateProxy } from "~/providers/ApolloProvider/utils/observeForcedUpdate";
import {
  hasStoredRelayRecords,
  relayStoragePrefix,
} from "~/lib/relay/relay.storage";
import type { RelayRow } from "~/lib/relay/relay.state";
import {
  CONFIG_UNAVAILABLE_DETAIL,
  RelayApiError,
} from "~/lib/relay/relay.errors";
import { RelayLifecycle } from "./relayLifecycle";

/** Terminal failure text; the row's verdict, never a pointer to a details panel. */
export function relayFailureText(row: RelayRow) {
  if (row.error?.code === "PERMIT_EXPIRED")
    return "The signature expired before it was processed. Sign a new request to try again.";
  return (
    row.error?.message ??
    `The action was ${row.status} and nothing was changed. Try again.`
  );
}
/** The network the app's wallets sign for */
const NETWORK = "basenet";

function useRelayOwner() {
  const payment = useGasPayment();
  const {
    identity: walletIdentity,
    getIdentity,
    signAuthPayload,
  } = useWalletContext();
  const user = useUserContext();
  const notifier = useNotificationsContext();
  const toaster = useToasterContext();
  const queryClient = useQueryClient();
  const invalidateFresh = useFreshQueryInvalidation();
  const location = useLocation();
  // Bumped whenever the lifecycle's records change
  const [version, render] = useReducer((n: number) => n + 1, 0);
  const { scope, wallet, chainId, toolkit, isGaslessOffered } = payment;
  const epoch = walletIdentity?.epoch ?? null;
  const identity = JSON.stringify([epoch, scope]);
  const currentIdentity = useRef(identity);
  currentIdentity.current = identity;
  const scopeReader = useRef<Omit<PermitScope, "revision"> | null>(null);
  scopeReader.current =
    scope && toolkit && wallet && chainId
      ? {
          wallet,
          // `scope` exists only while signed in with this wallet
          authenticatedWallet: wallet,
          network: NETWORK,
          rpcUrl: toolkit.rpc.getRpcUrl(),
          chainId,
          apiUrl: rwaApiUrl,
        }
      : null;
  const runtime = useMemo<PermitRuntime | null>(
    () =>
      toolkit
        ? {
            tezos: toolkit,
            ...createPermitWallet({ getIdentity, signAuthPayload }),
            getScope: () => {
              const current = getIdentity();
              if (!scopeReader.current || !current)
                throw new Error(
                  "Connect and sign in to the same wallet first."
                );
              // The epoch is read live: it also changes when the wallet goes
              // away and back before React renders
              return { ...scopeReader.current, revision: current.epoch };
            },
            refreshConfig: async () => {
              const result = await fetchRelayConfig();
              // An outage is not "relay off": never sign against the fallback.
              if (result.state !== "ready")
                throw new RelayApiError(
                  undefined,
                  "RELAY_UNAVAILABLE",
                  "retry",
                  CONFIG_UNAVAILABLE_DETAIL
                );
              return result.config;
            },
          }
        : null,
    [getIdentity, signAuthPayload, toolkit]
  );
  const effects = useRef({ user, toaster, invalidateFresh });
  effects.current = { user, toaster, invalidateFresh };
  const owner = useRef<RelayLifecycle | null>(null);
  const ownerIdentity = useRef<string | null>(null);
  const [storageError, setStorageError] = useReducer(
    (_old: string | null, next: string | null) => next,
    null
  );
  useEffect(() => {
    if (!scope || !wallet) return;
    let lifecycle: RelayLifecycle;
    try {
      // Where gasless is off there is nothing to follow, except actions sent
      // before it was switched off
      if (!isGaslessOffered && !hasStoredRelayRecords(localStorage, scope))
        return;
      lifecycle = new RelayLifecycle({
        scope,
        wallet,
        storage: window.localStorage,
        queryClient,
        isCurrent: () =>
          currentIdentity.current === identity &&
          (getIdentity()?.epoch ?? null) === epoch,
        changed: render,
        outcome: (row) => {
          void queryClient.invalidateQueries({
            queryKey: ["relay", scope, "credits"],
          });
          void queryClient.invalidateQueries({
            queryKey: ["relay", scope, "list"],
          });
          // Top-up rows in the history feed are a relay projection.
          if (row.intentKind === "fee_top_up")
            void queryClient.invalidateQueries({
              queryKey: ["fetchWalletOrderHistory"],
            });
          if (row.status !== "confirmed") return;
          if (
            [
              "place_buy_order",
              "place_sell_order",
              "cancel_orders",
              "process_refund",
            ].includes(row.intentKind ?? "")
          ) {
            for (const key of [
              "fetchWalletOpenOrders",
              "fetchWalletOrderHistory",
              "fetchWalletActivitySummary",
            ])
              void effects.current.invalidateFresh(key, {
                source: FreshnessSource.Orderbook,
              });
          }
          forcedUpdateProxy.hasForcedUpdate = true;
          void Promise.all([
            effects.current.user.refetchUserAccountStatus(),
            effects.current.user.refetchUserBalances(),
          ]).catch(() => {
            // Balances refresh on their own too; the action itself is done
            console.warn("Could not refresh the account after the action");
          });
        },
        notify: (row) => {
          // Order actions get their own backend notification (order_placed,
          // order_canceled, order_refunded); a grant is a setup step. Only a
          // top-up has no other success signal.
          if (row.status === "confirmed") {
            if (row.intentKind === "fee_top_up")
              effects.current.toaster.success(
                "Gas Credits added",
                "Your balance is updating."
              );
            return;
          }
          // The single failure toast, also for outcomes seen after a reload.
          effects.current.toaster.warning(
            "Gasless action failed",
            relayFailureText(row)
          );
        },
      });
      owner.current = lifecycle;
      ownerIdentity.current = identity;
      setStorageError(null);
      lifecycle.start();
      render();
    } catch {
      setStorageError(
        "Gasless actions need browser storage. Allow it for this site and reload."
      );
      return;
    }
    const handleStorage = (event: StorageEvent) => {
      if (
        event.key === null ||
        event.key.startsWith(relayStoragePrefix(scope))
      ) {
        lifecycle.restore();
        void lifecycle.reconcile();
      }
    };
    window.addEventListener("storage", handleStorage);
    return () => {
      lifecycle.stop();
      owner.current = null;
      ownerIdentity.current = null;
      window.removeEventListener("storage", handleStorage);
    };
  }, [
    epoch,
    getIdentity,
    identity,
    isGaslessOffered,
    queryClient,
    scope,
    wallet,
  ]);
  const lifecycle = ownerIdentity.current === identity ? owner.current : null;
  const authenticatedNotifier = Boolean(
    scope &&
      notifier.wallet === wallet &&
      notifier.status === NotifierConnectionStatus.Connected
  );
  useEffect(() => {
    lifecycle?.setNotifier(authenticatedNotifier);
  }, [authenticatedNotifier, lifecycle]);
  useEffect(() => {
    if (
      location.pathname.startsWith("/trade") ||
      location.pathname.startsWith("/portfolio")
    )
      void lifecycle?.reconcile();
  }, [lifecycle, location.pathname]);
  const handleRelayEvent = useCallback<NotifierChannelHandler>(
    (frame, eventWallet) => {
      lifecycle?.event(frame.event_id, eventWallet, frame.payload);
    },
    [lifecycle]
  );
  useNotifierEvent(
    NotifierChannel.Wallet,
    NotifierWalletEvent.RelayOperationUpdated,
    handleRelayEvent
  );
  return useMemo(() => {
    const records = lifecycle?.records ?? [];
    return {
      runtime,
      records,
      /** Live, for callbacks that run before the next render */
      getRecords: () => lifecycle?.records ?? [],
      error: storageError ?? lifecycle?.error ?? null,
      isReady: Boolean(lifecycle?.isReconciled && !lifecycle.error),
      isLocked: (contract: string) => !lifecycle || lifecycle.locked(contract),
      submit: async (
        signed: Awaited<ReturnType<typeof signPreparedPermit>>,
        onAttempt?: (id: string) => void
      ) => {
        if (!runtime || !lifecycle || !signed.ordinary)
          throw new Error("Gasless submission is unavailable.");
        const idempotencyKey = uuid();
        onAttempt?.(idempotencyKey);
        return lifecycle.submit(
          { ...signed.ordinary, idempotencyKey },
          () => assertPermitCurrent(runtime, signed.prepared),
          toPermitDeadline(signed.prepared.deadline)
        );
      },
      submitTopUp: async (
        signed: Awaited<ReturnType<typeof signPreparedPermit>>
      ) => {
        if (!runtime || !lifecycle || !signed.topUp)
          throw new Error("Gas Credits top-up is unavailable.");
        const config = await runtime.refreshConfig();
        return lifecycle.submitTopUp(signed.topUp, config, () =>
          assertPermitCurrent(runtime, signed.prepared)
        );
      },
    };
    // `version`: the lifecycle mutates its records in place
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lifecycle, runtime, storageError, version]);
}
const RelayContext = createContext<ReturnType<typeof useRelayOwner> | null>(
  null
);
export function RelayProvider({ children }: React.PropsWithChildren) {
  const value = useRelayOwner();
  return (
    <RelayContext.Provider value={value}>{children}</RelayContext.Provider>
  );
}
export function useRelay() {
  const value = useContext(RelayContext);
  if (!value) throw new Error("useRelay requires RelayProvider");
  return value;
}
