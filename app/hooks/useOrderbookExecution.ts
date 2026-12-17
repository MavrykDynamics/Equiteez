/**
 * Runs an orderbook action the way the wallet pays for gas: gasless through a
 * signed permit and the relay, or the existing MVRK transaction.
 *
 * The two are independent on chain, so the same order could execute twice:
 * neither starts while the other may still go through, and a failed gasless
 * action never turns into a user-paid one.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useApolloClient } from "@apollo/client/index";
import { useQuery } from "@tanstack/react-query";

import { validateOrderPlan } from "~/contracts/orderPlanValidation";
import { checkWhetherWalletAbortError, unknownToError } from "~/errors/error";
import { relayConfigQueryOptions } from "~/lib/apis/rwa/relay/relay";
import {
  isRelayOutcomeError,
  type OrderPlan,
  type OrderPlanRequest,
} from "~/lib/relay/orderPlan";
import {
  getPermitActionErrorMessage,
  startPermitAction,
  type PermitActionStep,
} from "~/lib/relay/permitAction";
import { getRelayEligibility } from "~/lib/relay/relay.eligibility";
import { assertNoStoredRelayLock } from "~/lib/relay/relay.storage";
import {
  getRelayFailureNotice,
  getRelayNoticeForCode,
  type RelayFailureNotice,
} from "~/lib/relay/relayFailure";
import {
  STATUS_CONFIRMING,
  STATUS_IDLE,
  STATUS_PENDING,
  type StatusFlag,
} from "~/lib/ui/use-status-flag";
import { useGasPayment } from "~/providers/GasPaymentProvider/GasPaymentProvider";
import { useRelay } from "~/providers/RelayProvider/RelayProvider";
import { useToasterContext } from "~/providers/ToasterProvider/toaster.provider";
import { getIsKycedForAddress } from "~/providers/UserProvider/helpers/userStatus.helpers";
import { USER_ACCOUNT_STATUS_QUERY } from "~/providers/UserProvider/queries/user.query";
import { useUserContext } from "~/providers/UserProvider/user.provider";
import { useWalletContext } from "~/providers/WalletProvider/wallet.provider";
import { assertNoOpenOrderbookAttempt } from "~/services/direct/openAttempts";

type Options = {
  request: OrderPlanRequest;
  /**
   * What the user entered. The action stops, and the form is kept, when it
   * changes before the order is sent; a market price that merely moved is not
   * an edit. Defaults to the request.
   */
  inputKey?: string;
  /** False while the action is not on screen, e.g. its popup is closed */
  isActive?: boolean;
  /** Why the action cannot be submitted, shown by the caller */
  validationMessage?: string;
  /** The MVRK transaction; reports its own result */
  invokeDirect: () => Promise<void>;
  /** A gasless action was confirmed */
  onConfirmed: () => void;
  /** The caller shows `failure`; otherwise relay failures are toasts */
  hasInlineFailure?: boolean;
  /** Shown while a signed permit is processed, as for an MVRK transaction */
  pendingToast?: { title: string; message: string };
};

function getRequestContracts(request: OrderPlanRequest) {
  if (!("book" in request)) {
    return { orderbookAddress: request.orderbookAddress };
  }

  return {
    orderbookAddress: request.book.address,
    tokenAddress:
      request.kind === "place_buy_order"
        ? request.book.quoteTokenAddress
        : request.book.baseTokenAddress,
  };
}

const KYC_REQUIRED = "Complete KYC in Portfolio → Wallet before trading.";

export function useOrderbookExecution(options: Options) {
  const payment = useGasPayment();
  const relay = useRelay();
  const { directExecution } = useWalletContext();
  const { isKyced, userAddress } = useUserContext();
  const apollo = useApolloClient();
  const { bug, loading, hideToasterMessage } = useToasterContext();
  const [step, setStep] = useState<PermitActionStep | null>(null);
  const [failure, setFailure] = useState<
    (RelayFailureNotice & { at: number }) | null
  >(null);

  const inputKey = options.inputKey ?? JSON.stringify(options.request);
  const isGasless = payment.method === "gasless";
  const config = useQuery({
    ...relayConfigQueryOptions(payment.scope ?? "unresolved"),
    enabled: Boolean(isGasless && payment.scope && options.isActive !== false),
    refetchInterval: 60_000,
  });

  const planRef = useRef<OrderPlan | null>(null);
  const isMountedRef = useRef(true);
  const isRunningRef = useRef(false);
  const pendingToastIdRef = useRef<string>();
  const current = useRef({ options, inputKey, relay, directExecution });
  current.current = { options, inputKey, relay, directExecution };

  const hidePendingToast = useCallback(() => {
    if (pendingToastIdRef.current) {
      hideToasterMessage(pendingToastIdRef.current);
    }
    pendingToastIdRef.current = undefined;
  }, [hideToasterMessage]);
  const hidePendingToastRef = useRef(hidePendingToast);
  hidePendingToastRef.current = hidePendingToast;

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      // Only this screen stops following it: RelayProvider still does, and
      // reports the result
      planRef.current?.stop();
      hidePendingToastRef.current();
    };
  }, []);

  // The running action settles on the relay's records
  useEffect(() => {
    planRef.current?.reconcile();
  }, [relay.records]);

  // A failure belongs to the order and the payment method it happened with
  useEffect(() => setFailure(null), [inputKey]);
  useEffect(() => {
    setFailure((previous) =>
      previous?.kind === "payment-mismatch" ? previous : null
    );
  }, [payment.method]);
  // A top-up confirmed after a shortage resolves it
  useEffect(() => {
    if (failure?.kind !== "credit-shortage") return;
    const isToppedUp = relay.records.some(
      ({ row }) =>
        row?.intentKind === "fee_top_up" &&
        row.status === "confirmed" &&
        Date.parse(row.updatedAt ?? "") > failure.at
    );
    if (isToppedUp) setFailure(null);
  }, [failure, relay.records]);

  const eligibility =
    isGasless && payment.wallet
      ? getRelayEligibility({
          config: config.data ?? { state: "loading" },
          wallet: payment.wallet,
          authenticatedWallet: payment.wallet,
          isAuthLoading: false,
          action: options.request.kind,
          ...getRequestContracts(options.request),
        })
      : null;
  const isConfigPending =
    eligibility?.eligible === false && eligibility.reason === "config-loading";
  /** Why gasless cannot be used for this order at all */
  const unavailable =
    !eligibility || eligibility.eligible || isConfigPending
      ? null
      : getRelayNoticeForCode(
          eligibility.reason === "unsupported-contract"
            ? "CONTRACT_NOT_RELAYABLE"
            : config.data?.state === "ready"
              ? "RELAY_DISABLED"
              : "RELAY_UNAVAILABLE"
        );
  const blocker =
    (payment.hasLoadError ? payment.error : null) ??
    (isGasless && !unavailable ? relay.error : null) ??
    undefined;
  const isWaiting = Boolean(
    userAddress &&
      !blocker &&
      !unavailable &&
      (payment.method === null ||
        (isGasless && (isConfigPending || !relay.isReady)))
  );

  const runDirect = async () => {
    const { orderbookAddress, tokenAddress } = getRequestContracts(
      options.request
    );

    try {
      // Reads this browser only: an outage of the relay must not stop MVRK
      if (payment.scope) {
        assertNoStoredRelayLock(
          window.localStorage,
          payment.scope,
          tokenAddress ? [orderbookAddress, tokenAddress] : [orderbookAddress]
        );
      }
    } catch (error) {
      bug(unknownToError(error)?.message || "The action could not be started.");
      return;
    }

    await options.invokeDirect();
  };

  const runGasless = async () => {
    const { runtime } = relay;

    if (!runtime) return;

    const startedKey = inputKey;
    const isUnchanged = () => current.current.inputKey === startedKey;
    const assertForm = () => {
      if (!isUnchanged()) {
        throw new Error("The order was changed. Review it and submit again.");
      }
      if (current.current.options.validationMessage) {
        throw new Error(current.current.options.validationMessage);
      }
    };

    setFailure(null);
    setStep("preparing");

    try {
      const { plan, done } = startPermitAction(
        options.request,
        {
          runtime,
          isLocked: (contract) => current.current.relay.isLocked(contract),
          records: () => current.current.relay.getRecords(),
          submit: (signed, onAttempt) =>
            current.current.relay.submit(signed, onAttempt),
          // Runs before each signature and again before the permit is sent
          validate: async (request, reviewRuntime) => {
            assertForm();
            const scope = JSON.stringify(runtime.getScope());
            const { wallet } = runtime.getScope();
            const [{ data }] = await Promise.all([
              apollo.query({
                query: USER_ACCOUNT_STATUS_QUERY,
                variables: { address: wallet },
                fetchPolicy: "network-only",
              }),
              validateOrderPlan(reviewRuntime, request),
              assertNoOpenOrderbookAttempt(
                current.current.directExecution?.tracking
              ),
            ]);

            if (JSON.stringify(runtime.getScope()) !== scope) {
              throw new Error("The wallet changed. Review the order again.");
            }
            if (!getIsKycedForAddress(data, wallet)) {
              throw new Error(KYC_REQUIRED);
            }
            assertForm();
          },
        },
        (next) => {
          const toast = current.current.options.pendingToast;

          // Not while the wallet asks for the order's own signature after a
          // token permission
          if (next !== "processing") hidePendingToast();
          else if (
            toast &&
            isMountedRef.current &&
            !pendingToastIdRef.current
          ) {
            pendingToastIdRef.current = loading(
              toast.title,
              toast.message,
              false
            );
          }
          if (isMountedRef.current) setStep(next);
        }
      );

      planRef.current = plan;
      await done;

      // Keeps what the user typed while the order was processed
      if (isMountedRef.current && isUnchanged()) {
        current.current.options.onConfirmed();
      }
    } catch (error) {
      const notice = getRelayFailureNotice(error);

      if (notice?.kind === "payment-mismatch") payment.reload();
      if (!isMountedRef.current) return;

      if (notice && current.current.options.hasInlineFailure) {
        setFailure({ ...notice, at: Date.now() });
      } else if (
        // RelayProvider shows the toast of an action the relay failed
        !isRelayOutcomeError(error) &&
        !checkWhetherWalletAbortError(error)
      ) {
        bug(
          getPermitActionErrorMessage(error) ||
            unknownToError(error)?.message ||
            "Unable to complete the action."
        );
      }
    } finally {
      hidePendingToast();
      planRef.current = null;
      if (isMountedRef.current) setStep(null);
    }
  };

  const execute = async () => {
    if (
      isRunningRef.current ||
      options.validationMessage ||
      blocker ||
      unavailable ||
      isWaiting
    ) {
      return;
    }

    isRunningRef.current = true;
    try {
      if (payment.method === "mvrk") await runDirect();
      else if (isGasless && isKyced) await runGasless();
      else if (isGasless) bug(KYC_REQUIRED);
    } finally {
      isRunningRef.current = false;
    }
  };

  return {
    execute,
    method: payment.method,
    isBusy: step !== null,
    /** Button states of a gasless action, as for an MVRK transaction */
    status: (step === "processing"
      ? STATUS_CONFIRMING
      : step
        ? STATUS_PENDING
        : STATUS_IDLE) as StatusFlag,
    /** Payment settings or relay state still loading */
    isWaiting,
    /** Nothing can be submitted until this is resolved */
    blocker,
    /** Gasless cannot be used for this order; MVRK can */
    unavailable,
    /** The last attempt failed; the order can be submitted again */
    failure,
    /** Orders are paid with Gas Credits rather than sponsored */
    isCharged: Boolean(
      config.data?.config.enabled && config.data.config.fee.enabled
    ),
  };
}
