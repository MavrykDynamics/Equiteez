import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { BigNumber } from "bignumber.js";
import { useConfig, useSwitchChain } from "wagmi";

import { INTENTS_DEFAULT_SLIPPAGE_BPS } from "~/consts/intents";
import { USDT_BRIDGE } from "~/consts/usdtBridge";
import { getUsdtBridgeAmountError } from "~/contracts/usdtBridge.contract";
import { useIntentsCatalog } from "~/hooks/useIntentsCatalog";
import { useIntentsPreview } from "~/hooks/useIntentsPreview";
import { useIntentWalletHoldings } from "~/hooks/useIntentWalletHoldings";
import { useActionAvailability } from "~/providers/WalletProvider/useActionAvailability";
import {
  getIntentsApi,
  IntentsApiError,
  isIntentsApiError,
  type IntentOperationRequest,
  type IntentPreview,
  type IntentPreviewRequest,
} from "~/lib/apis/intents";
import {
  canRequestIntentFunding,
  markIntentSentExternally,
  simulateIntentFunding,
} from "~/contracts/intentsFunding.contract";
import {
  intentCatalogStatusCopy,
  getIntentAmountError,
  getIntentSlippageError,
  isIntentRecipient,
  toRawAmount,
  type IntentSettlement,
  type IntentSourceOption,
} from "~/lib/intents/intentCatalog";
import {
  INTENT_BRIDGE_DESTINATION,
  INTENT_BRIDGE_OPTION,
  isIntentBridgeOption,
} from "~/lib/intents/intentBridge";
import {
  newIdempotencyKey,
  newOperationCapability,
} from "~/lib/intents/intentCapability";
import {
  getAssetHoldingStatus,
  pickFirstFundedOption,
} from "~/lib/intents/intentHoldings";
import {
  getRefundAddressError,
  normalizeRefundAddress,
} from "~/lib/intents/intentNetworks";
import {
  createIntentRecord,
  getInstructionsMismatch,
  getOperationMismatch,
  hasIntentFundsObserved,
  type IntentRecord,
} from "~/lib/intents/intentOperation";
import {
  getAcceptedMinAmountOut,
  getIntentErrorCopy,
  getIntentRequestKey,
  isIntentCatalogChangedError,
  isIntentInstructionsExpired,
  isIntentPreviewExpired,
  isRetryableIntentError,
  toIntentPreviewRequest,
} from "~/lib/intents/intentQuote";
import type { EthereumContext } from "~/providers/EthereumProvider/ethereum.provider.types";
import { useIntentSourceBalance } from "~/providers/EthereumProvider/hooks/useIntentSourceBalance";
import { canIntentWalletSend } from "~/lib/intents/intentFunding";
import {
  getIntentIssueCopy,
  isIntentIssueReview,
} from "~/lib/intents/intentIssue";
import { useIntentsFunding } from "~/providers/EthereumProvider/hooks/useIntentsFunding";
import { useUsdtBridgeEstimate } from "~/providers/EthereumProvider/hooks/useUsdtBridgeEstimate";
import { useIntentWalletsContext } from "~/providers/IntentWalletsProvider/IntentWalletsProvider";
import type { IntentWalletAccount } from "~/lib/intents/wallets";
import type { IntentOperations } from "~/providers/TransactionsProvider/intentOperations";
import { toIntentWidget } from "~/providers/TransactionsProvider/intentWidget";
import { useTransactionsContext } from "~/providers/TransactionsProvider/TransactionsProvider";

type Params = {
  /** Active Equiteez Mavryk account: the only recipient this flow supports. */
  recipient: string | null;
  ethereumWallet: EthereumContext;
  /**
   * Whether Deposit Funds is open: the connected wallets' balances are
   * scanned only then. Defaults to true.
   */
  isOpen?: boolean;
};

type ReviewBase = {
  /** Inputs the request was built from; a different key invalidates it. */
  key: string;
  session: IntentOperations;
  option: IntentSourceOption;
  settlement: IntentSettlement;
  /** Exact body for POST /v1/operations. */
  request: IntentOperationRequest;
  /** The fresh preview the accepted minimum comes from. */
  preview: IntentPreview;
  /** Connected wallet that will send: an EVM address or a network wallet. */
  sourceWallet?: string | IntentWalletAccount;
  /** Local identity; its record holds the capability and idempotency key. */
  localId: string;
};
export type IntentsReview =
  | { phase: "form" }
  /** Local review of the request; nothing sent yet. */
  | (ReviewBase & { phase: "review" | "creating" })
  /** Persisted operation: preparing the quote, then showing instructions. */
  | (ReviewBase & { phase: "operation" })
  /** A committed operation shown in the modal (same model as the widget). */
  | { phase: "tracking"; session: IntentOperations; localId: string };

/**
 * Review of a direct bridge deposit (`INTENT_BRIDGE_OPTION`). Nothing is
 * created on a backend: Confirm asks the wallet to approve USDT (when the
 * allowance is short) and to call `wrapToken`; `ethereumWallet.bridge`
 * runs and tracks it, the widget follows the published record.
 */
export type IntentsBridgeReview = {
  /** Inputs the review was built from; a different key closes it. */
  key: string;
  option: IntentSourceOption;
  amount: BigNumber;
  recipient: string;
  /** Lower-cased EVM wallet that sends. */
  sourceWallet: string;
};

/** Bridge review on screen: before the lock is broadcast, then tracking. */
export type IntentsBridgeView = "review" | "tracking";

/**
 * What the operation step can show, derived from the backend snapshot.
 * `note` is a waiting issue (e.g. 1Click unavailable) beside the normal flow.
 */
export type IntentsOperationView =
  | { status: "preparing"; note?: string }
  | { status: "ready"; note?: string }
  | { status: "paused" }
  | { status: "expired" }
  /** `reason`: the backend's issue copy, when it gave one. */
  | { status: "rejected"; reason?: string }
  /** An operator has to look: no payment is offered, nothing is replaced. */
  | { status: "review"; title: string; detail: string }
  | { status: "mismatch"; detail: string };

const noRecords: ReadonlyMap<string, IntentRecord> = new Map();
const noSubscribe = () => () => {};

const toApiError = (error: unknown) =>
  isIntentsApiError(error)
    ? error
    : new IntentsApiError(
        "UNKNOWN",
        error instanceof Error ? error.message : "Unexpected error."
      );

const errorMessage = (error: unknown) =>
  isIntentsApiError(error)
    ? getIntentErrorCopy(error)
    : error instanceof Error
      ? error.message
      : "Something went wrong.";

export function getIntentsOperationView(
  record: IntentRecord | undefined,
  now: number
): IntentsOperationView {
  const backend = record?.backend;
  if (!record || !backend) return { status: "preparing" };
  const mismatch = getOperationMismatch(record, backend);
  if (mismatch) return { status: "mismatch", detail: mismatch };
  const { issue } = backend;
  const issueCopy = issue ? getIntentIssueCopy(issue) : null;
  if (issueCopy && isIntentIssueReview(issue))
    return {
      status: "review",
      title: issueCopy.title,
      detail: `${issueCopy.description} Contact support with operation ID ${backend.id}.`,
    };
  if (backend.closure !== "OPEN")
    return issueCopy
      ? { status: "rejected", reason: issueCopy.description }
      : { status: "rejected" };
  // A pause can be reported before the funding status follows it.
  if (issue?.code === "FUNDING_PAUSED") return { status: "paused" };
  const note =
    issueCopy && issue?.userAction === "WAIT"
      ? issueCopy.description
      : undefined;
  switch (backend.fundingStatus) {
    case "AVAILABLE": {
      const instructions = backend.fundingInstructions;
      if (!instructions) return { status: "preparing", note };
      const detail = getInstructionsMismatch(record, instructions);
      if (detail) return { status: "mismatch", detail };
      return isIntentInstructionsExpired(instructions.fundingExpiresAt, now)
        ? { status: "expired" }
        : { status: "ready", note };
    }
    case "PAUSED":
      return { status: "paused" };
    case "EXPIRED":
      return { status: "expired" };
    case "NOT_READY":
      return { status: "preparing", note };
    default:
      // OBSERVED is handled by tracking; UNKNOWN never enables funding.
      return { status: "mismatch", detail: "funding status" };
  }
}

/** Orchestrates the 1Click deposit inside Deposit Funds. */
export function useIntentsDeposit({
  recipient,
  ethereumWallet,
  isOpen = true,
}: Params) {
  const catalogState = useIntentsCatalog();
  const { catalog } = catalogState;
  const { account, intentSession, refreshIntent } = useTransactionsContext();
  const depositAvailability = useActionAvailability("bridge.deposit");
  const { chains } = useConfig();
  const api = getIntentsApi();
  const [selectedAssetId, setSelectedAssetId] = useState<string | null>(null);
  const [amount, setAmount] = useState<BigNumber | undefined>();
  const [slippageBps, setSlippageBps] = useState(INTENTS_DEFAULT_SLIPPAGE_BPS);
  const [refundInput, setRefundInputState] = useState("");
  const [isRefundConfirmed, setIsRefundConfirmed] = useState(false);
  const [networkError, setNetworkError] = useState<string | null>(null);
  const [review, setReview] = useState<IntentsReview>({ phase: "form" });
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [reviewNotice, setReviewNotice] = useState<string | null>(null);
  const [isPreparingReview, setIsPreparingReview] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const { switchChainAsync, isPending: isSwitching } = useSwitchChain();
  const intentWallets = useIntentWalletsContext();
  const runRef = useRef(0);
  const busyRef = useRef(false);
  const funding = useIntentsFunding();
  const records = useSyncExternalStore(
    intentSession?.subscribe ?? noSubscribe,
    () => intentSession?.getSnapshot().records ?? noRecords,
    () => noRecords
  );
  const activeRecord =
    "localId" in review && review.session === intentSession
      ? records.get(review.localId)
      : undefined;
  // Once a wallet request was made, the operation outlives the inputs.
  const hasFundingStarted = Boolean(
    activeRecord &&
      activeRecord.fundingState !== "abandoned" &&
      !canRequestIntentFunding(activeRecord.fundingState)
  );

  const isCatalogAvailable = catalog?.status === "available";
  // The direct bridge needs no 1Click metadata, so it is always offered;
  // 1Click assets only while the catalog accepts new transfers.
  const options = useMemo(
    () => [
      INTENT_BRIDGE_OPTION,
      ...(catalog?.status === "available" ? catalog.options : []),
    ],
    [catalog]
  );
  // 1Click is off (service down, disabled, paused or empty): the deposit
  // goes on with the direct bridge alone.
  const isBridgeOnly =
    catalogState.status !== "loading" &&
    options.every((option) => isIntentBridgeOption(option));
  const settlement = catalog?.settlement;
  const selected = useMemo(
    () =>
      options.find((option) => option.assetId === selectedAssetId) ??
      options[0],
    [options, selectedAssetId]
  );
  const network = selected?.network;
  const isBridge = isIntentBridgeOption(selected);
  const destination = isBridge
    ? INTENT_BRIDGE_DESTINATION
    : settlement?.destination;
  const catalogError =
    catalog && catalog.status !== "available"
      ? intentCatalogStatusCopy[catalog.status]
      : null;

  // A connected wallet sends in one click: the wagmi wallet for EVM assets,
  // the network's own wallet (Solana, NEAR, Aptos, Bitcoin) otherwise. Without
  // one, any wallet or exchange pays the deposit address.
  const walletAddress = ethereumWallet.userAddress;
  const isEvmChainConfigured = Boolean(
    network?.evmChainId &&
      chains.some((chain) => chain.id === network.evmChainId)
  );
  const canEvmSend = Boolean(
    selected?.evmToken &&
      isEvmChainConfigured &&
      walletAddress &&
      ethereumWallet.isConnected
  );
  const family = network?.family;
  const nativeAccount =
    family && family !== "evm" && intentWallets.isSupported(family)
      ? intentWallets.accounts[family]
      : undefined;
  // The wallet's account must be a valid refund address on the network.
  const canNativeSend = Boolean(
    nativeAccount &&
      network &&
      !getRefundAddressError(network, nativeAccount.address)
  );
  // Mock mode fakes 1Click on mainnets; the bridge is a real testnet send.
  const canWalletSend = isBridge
    ? canEvmSend
    : (canEvmSend || canNativeSend) && api.env !== "mock";
  const sendingWallet: string | IntentWalletAccount | undefined = !canWalletSend
    ? undefined
    : canEvmSend
      ? walletAddress!.toLowerCase()
      : nativeAccount;
  const sourceWallet =
    typeof sendingWallet === "string" ? sendingWallet : sendingWallet?.address;
  const sendingWalletName = canEvmSend
    ? undefined
    : canWalletSend
      ? nativeAccount?.walletName
      : undefined;
  const sourceBalance = useIntentSourceBalance(selected, sourceWallet ?? null);
  // What the connected wallets hold, to list only networks and assets the
  // user can pay with. Read-only, so it also runs against the mock backend.
  const holdings = useIntentWalletHoldings({
    options,
    evmOwner:
      ethereumWallet.isConnected && walletAddress
        ? walletAddress.toLowerCase()
        : null,
    nativeAccounts: intentWallets.accounts,
    enabled: isOpen && catalogState.status !== "loading",
  });
  // Until the user picks an asset, start from one they hold. Never after a
  // pick, during a review, or once an amount or refund address was entered.
  const firstFunded = pickFirstFundedOption(options, holdings);
  const shouldPickFunded = Boolean(
    firstFunded &&
      selectedAssetId === null &&
      review.phase === "form" &&
      amount === undefined &&
      !refundInput &&
      selected &&
      getAssetHoldingStatus(holdings, selected.assetId) !== "funded"
  );
  useEffect(() => {
    if (shouldPickFunded && firstFunded)
      setSelectedAssetId(firstFunded.assetId);
  }, [firstFunded, shouldPickFunded]);

  const isWrongNetwork = Boolean(
    canWalletSend &&
      canEvmSend &&
      ethereumWallet.chainId !== network?.evmChainId
  );

  // Refunds go to the sending wallet when there is one; otherwise to an
  // address the user pastes and confirms (backend.md §6.2, §7). The bridge
  // has no refunds: the wallet's own transaction either locks or reverts.
  const isRefundFromWallet = isBridge || Boolean(sourceWallet);
  const refundAddress =
    network && (sourceWallet ?? refundInput.trim())
      ? normalizeRefundAddress(network, sourceWallet ?? refundInput)
      : "";
  const refundError =
    network && !isRefundFromWallet && refundInput.trim()
      ? getRefundAddressError(network, refundInput)
      : null;
  const isRefundReady = Boolean(
    network &&
      refundAddress &&
      (isRefundFromWallet ||
        (!getRefundAddressError(network, refundInput) && isRefundConfirmed))
  );

  const decimals = selected?.asset.decimals ?? 0;
  const amountIn = selected && amount ? toRawAmount(amount, decimals) : null;
  const amountError = selected
    ? (getIntentAmountError(
        selected,
        amount,
        canWalletSend ? sourceBalance.balance : undefined
      ) ?? (isBridge ? getUsdtBridgeAmountError(amount) : null))
    : null;
  // A price doesn't need the funds: it also shows for more than the balance.
  const priceAmountError = selected
    ? getIntentAmountError(selected, amount)
    : null;
  const slippageError = getIntentSlippageError(slippageBps);
  // The connected Mavryk wallet must be the authenticated tracking account,
  // and its wallet type allowed to receive deposits (email wallets are gated).
  const sessionError =
    recipient && !depositAvailability.isAllowed
      ? depositAvailability.reason
      : recipient && (account !== recipient || (!isBridge && !intentSession))
        ? "Your Equiteez session is not ready. Reconnect your Mavryk wallet to continue."
        : recipient && !isBridge && !isIntentRecipient(recipient)
          ? "Cross-chain deposits can only go to mv1 Mavryk accounts. Use Receive On Mavryk instead."
          : null;

  // The refund address is validated before any price (backend.md §6.2).
  const previewRequest = useMemo<IntentPreviewRequest | null>(
    () =>
      !isBridge &&
      isCatalogAvailable &&
      selected &&
      settlement &&
      account &&
      recipient === account &&
      !sessionError &&
      amountIn &&
      amountIn !== "0" &&
      !priceAmountError &&
      !slippageError &&
      network &&
      refundAddress &&
      !getRefundAddressError(network, refundAddress)
        ? {
            sourceAssetId: selected.assetId,
            settlementTokenId: settlement.id,
            settlementTokenVersion: settlement.version,
            recipient: account,
            refundAddress,
            amountIn,
            slippageBps,
          }
        : null,
    [
      account,
      amountIn,
      isBridge,
      isCatalogAvailable,
      network,
      priceAmountError,
      recipient,
      refundAddress,
      selected,
      sessionError,
      settlement,
      slippageBps,
      slippageError,
    ]
  );
  const preview = useIntentsPreview(previewRequest);
  const previewError = preview.error ? getIntentErrorCopy(preview.error) : null;
  // Unlike the price, a review needs the funds.
  const reviewRequest = amountError ? null : previewRequest;

  // Network fee of the approve + wrap transactions, for the bridge only.
  const isBridgeReady = Boolean(
    isBridge &&
      canWalletSend &&
      account &&
      recipient === account &&
      !sessionError &&
      amountIn &&
      amountIn !== "0" &&
      !amountError
  );
  const bridgeEstimate = useUsdtBridgeEstimate(
    isBridgeReady ? walletAddress : null,
    amount,
    recipient ?? "",
    isOpen && isBridgeReady
  );

  const canReview = isBridge
    ? isBridgeReady && sourceBalance.status === "ready" && !isPreparingReview
    : Boolean(
        reviewRequest &&
          preview.status === "ready" &&
          isRefundReady &&
          (!canWalletSend || sourceBalance.status === "ready") &&
          !isPreparingReview
      );
  const requestKey = isBridge
    ? `bridge|${account ?? ""}|${recipient ?? ""}|${amountIn ?? ""}|${sourceWallet ?? ""}`
    : `${getIntentRequestKey({
        account,
        ...(reviewRequest ?? {}),
      })}|${sourceWallet ?? ""}`;
  const keyRef = useRef(requestKey);
  keyRef.current = requestKey;
  const sessionRef = useRef(intentSession);
  sessionRef.current = intentSession;

  /** Drops an operation that was never funded so it is neither shown nor sent. */
  const abandon = useCallback((session: IntentOperations, localId: string) => {
    const record = session.get(localId);
    if (record?.fundingState === "not_started")
      session.upsert({
        ...record,
        fundingState: "abandoned",
        sequence: record.sequence + 1,
      });
  }, []);

  const reviewRef = useRef(review);
  reviewRef.current = review;
  const resetReview = useCallback(
    (error: string | null = null) => {
      runRef.current += 1;
      const current = reviewRef.current;
      if ("localId" in current) abandon(current.session, current.localId);
      setReview({ phase: "form" });
      setReviewError(error);
      setReviewNotice(null);
      setIsPreparingReview(false);
    },
    [abandon]
  );

  // A changed Equiteez session always leaves the view (never show another
  // account's operation); other input changes only matter before funding.
  useEffect(() => {
    if (review.phase === "form") return;
    if (review.session !== intentSession) {
      const old = review.session.get(review.localId);
      const wasFunded =
        old &&
        old.fundingState !== "abandoned" &&
        !canRequestIntentFunding(old.fundingState);
      resetReview(
        wasFunded
          ? null
          : "The deposit was cleared because your account changed."
      );
      return;
    }
    if (review.phase === "tracking") return;
    if (review.key === requestKey || hasFundingStarted) return;
    // Published instructions stay on screen: the user may already have paid
    // the address from another wallet. Only an unpublished review is reset.
    if (review.phase === "operation" && activeRecord?.lastInstructions) return;
    resetReview(
      "The deposit was cleared because your account, wallet, amount, refund address or slippage changed."
    );
  }, [
    activeRecord,
    requestKey,
    intentSession,
    review,
    resetReview,
    hasFundingStarted,
  ]);

  // Once the wallet returned (or a reload left the prompt open), the user
  // reported sending, or the backend saw funds, the modal follows the
  // operation instead of the deposit screen.
  const isPrompting = Boolean(funding.busyId);
  useEffect(() => {
    if (review.phase !== "operation" || !activeRecord) return;
    const { fundingState } = activeRecord;
    if (
      fundingState === "broadcast" ||
      fundingState === "confirmed" ||
      fundingState === "unknown" ||
      fundingState === "reverted" ||
      fundingState === "external" ||
      (fundingState === "prompted" && !isPrompting) ||
      hasIntentFundsObserved(activeRecord.backend)
    )
      setReview({
        phase: "tracking",
        session: review.session,
        localId: review.localId,
      });
  }, [review, activeRecord, isPrompting]);

  // Countdown clock while a preview or instructions may be on screen.
  const isClockNeeded =
    review.phase === "operation" || review.phase === "review";
  useEffect(() => {
    if (!isClockNeeded) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1_000);
    return () => clearInterval(timer);
  }, [isClockNeeded]);

  const operationView = useMemo(
    () =>
      review.phase === "operation"
        ? getIntentsOperationView(activeRecord, now)
        : null,
    [activeRecord, now, review.phase]
  );

  // A rejected quote (no executable quote met the accepted minimum) or one
  // that expired before funding goes back to the form; nothing was sent.
  useEffect(() => {
    if (review.phase !== "operation" || !activeRecord) return;
    if (activeRecord.fundingState !== "not_started") return;
    if (operationView?.status === "rejected")
      resetReview(
        operationView.reason ??
          "We couldn't get a price that meets your minimum. Nothing was sent. Try a higher slippage tolerance or a different amount."
      );
    else if (operationView?.status === "expired")
      resetReview(
        "The deposit window closed. Do not send to that address; review again for a new one."
      );
  }, [activeRecord, operationView, resetReview, review.phase]);

  // Direct bridge deposit (USDT on the bridge chain → wUSDT on Mavryk).
  const bridge = ethereumWallet.bridge;
  const [bridgeReview, setBridgeReview] = useState<IntentsBridgeReview | null>(
    null
  );
  const [bridgeError, setBridgeError] = useState<string | null>(null);
  const bridgeBusyRef = useRef(false);
  const bridgeState = bridgeReview ? bridge.state : null;
  const bridgeLockHash =
    bridgeState?.progress?.step === "lock"
      ? bridgeState.progress.hash
      : undefined;
  // Once the lock is broadcast, the modal follows the deposit like the widget.
  const bridgeView: IntentsBridgeView | null = !bridgeReview
    ? null
    : bridgeLockHash
      ? "tracking"
      : "review";
  const isBridgeBusy = Boolean(bridgeState?.isBusy);
  const resetBridge = bridge.reset;

  const closeBridgeReview = useCallback(
    (error: string | null = null) => {
      resetBridge();
      setBridgeReview(null);
      setBridgeError(null);
      setReviewError(error);
    },
    [resetBridge]
  );

  // Changed inputs close a review that has not locked anything yet.
  useEffect(() => {
    if (!bridgeReview || bridgeLockHash || isBridgeBusy) return;
    if (bridgeReview.key !== requestKey)
      closeBridgeReview(
        "The deposit was cleared because your account, wallet or amount changed."
      );
  }, [
    bridgeLockHash,
    bridgeReview,
    closeBridgeReview,
    isBridgeBusy,
    requestKey,
  ]);

  /**
   * Approve (when the allowance is short) and `wrapToken` from the connected
   * wallet, after switching it to the bridge chain. Errors stay on the review.
   */
  const confirmBridge = useCallback(async () => {
    const current = bridgeReview;
    if (!current || bridgeBusyRef.current) return;
    bridgeBusyRef.current = true;
    setBridgeError(null);
    try {
      if (ethereumWallet.chainId !== USDT_BRIDGE.chainId) {
        try {
          await switchChainAsync({ chainId: USDT_BRIDGE.chainId });
        } catch {
          setBridgeError(
            `Unable to switch networks. Select ${USDT_BRIDGE.chainName} in your wallet and try again.`
          );
          return;
        }
      }
      let isStarted = false;
      await bridge.submit(current.amount, current.recipient, () => {
        isStarted = true;
      });
      // `submit` returns without a run while an earlier one still confirms
      // or when the Equiteez session does not match the recipient.
      if (!isStarted)
        setBridgeError(
          "The deposit could not start. If an earlier deposit is still confirming, wait a moment and try again."
        );
      void sourceBalance.refetch();
    } finally {
      bridgeBusyRef.current = false;
    }
  }, [
    bridge,
    bridgeReview,
    ethereumWallet.chainId,
    sourceBalance,
    switchChainAsync,
  ]);

  /**
   * Local review: refreshes metadata and the price, then builds the exact
   * request from the fresh preview (backend.md §6.1–6.3). Nothing is sent.
   * A bridge deposit has no price to fetch: its review opens directly.
   */
  const startReview = useCallback(async () => {
    if (isBridge) {
      if (!canReview || !selected || !amount || !recipient || !sourceWallet)
        return;
      resetBridge();
      setReviewError(null);
      setBridgeError(null);
      setBridgeReview({
        key: requestKey,
        option: selected,
        amount,
        recipient,
        sourceWallet,
      });
      return;
    }
    if (
      !canReview ||
      !selected ||
      !settlement ||
      !previewRequest ||
      !intentSession
    )
      return;
    const runId = ++runRef.current;
    const key = requestKey;
    setReviewError(null);
    setReviewNotice(null);
    setIsPreparingReview(true);
    try {
      const metadata = await catalogState.refetch();
      if (runId !== runRef.current) return;
      if (metadata.error) throw metadata.error;
      const fresh = await preview.fetchFresh(previewRequest);
      if (runId !== runRef.current || keyRef.current !== key) return;
      setReview({
        phase: "review",
        key,
        session: intentSession,
        option: selected,
        settlement,
        request: {
          ...previewRequest,
          acceptedMinAmountOut: getAcceptedMinAmountOut(fresh),
        },
        preview: fresh,
        sourceWallet: sendingWallet,
        localId: newIdempotencyKey(),
      });
    } catch (error) {
      if (runId !== runRef.current) return;
      setReviewError(errorMessage(error));
    } finally {
      if (runId === runRef.current) setIsPreparingReview(false);
    }
  }, [
    amount,
    canReview,
    catalogState,
    intentSession,
    isBridge,
    preview,
    previewRequest,
    recipient,
    requestKey,
    resetBridge,
    selected,
    settlement,
    sendingWallet,
    sourceWallet,
  ]);

  /**
   * Persist capability + idempotency key + exact request, then POST. A lost
   * response is retried with the same three; only a definitive rejection
   * needs a fresh scope (backend.md §5). An expired preview is refreshed
   * first; a changed minimum is shown for a new confirmation.
   */
  const confirmRequest = useCallback(async () => {
    if (busyRef.current || review.phase !== "review") return;
    busyRef.current = true;
    const runId = ++runRef.current;
    let current = review;
    const { session, localId } = current;
    const isCurrent = () =>
      runId === runRef.current &&
      sessionRef.current === session &&
      keyRef.current === current.key;
    setReviewError(null);
    setReviewNotice(null);
    try {
      let record = session.get(localId);
      if (!record) {
        setReview({ ...current, phase: "creating" });
        if (isIntentPreviewExpired(current.preview)) {
          // A preview takes exactly seven fields: no accepted minimum.
          const fresh = await preview.fetchFresh(
            toIntentPreviewRequest(current.request)
          );
          if (!isCurrent()) return;
          const accepted = getAcceptedMinAmountOut(fresh);
          if (accepted !== current.request.acceptedMinAmountOut) {
            setReview({
              ...current,
              phase: "review",
              preview: fresh,
              request: { ...current.request, acceptedMinAmountOut: accepted },
            });
            setReviewNotice(
              "The price changed. Check the new amounts and confirm again."
            );
            return;
          }
          current = { ...current, preview: fresh };
        }
        // Every new transfer intent gets its own random scope.
        record = createIntentRecord({
          localId,
          account: session.account,
          env: session.env,
          option: current.option,
          settlement: current.settlement,
          request: current.request,
          expectedDestinationAmount: current.preview.destinationAmountOut,
          sourceWallet: current.sourceWallet,
          credentials: {
            capability: newOperationCapability(),
            idempotencyKey: newIdempotencyKey(),
          },
        });
        // Persisted before the first POST; never regenerated for retries.
        if (!session.upsert(record) || !session.get(localId))
          throw new Error("Deposit recovery data could not be saved.");
      }
      setReview({ ...current, phase: "creating" });
      const { operation } = await getIntentsApi().createOperation(
        {
          capability: record.capability,
          idempotencyKey: record.idempotencyKey,
        },
        record.request
      );
      session.applyBackend(localId, operation);
      const saved = session.get(localId);
      if (!saved) throw new Error("Deposit record is unavailable.");
      const mismatch = getOperationMismatch(saved, operation);
      const isStale = !isCurrent();
      if (mismatch || isStale)
        session.upsert({
          ...saved,
          fundingState: "abandoned",
          fundingError: mismatch
            ? `Backend operation ${mismatch} does not match the request.`
            : undefined,
          sequence: saved.sequence + 1,
        });
      if (isStale) return; // Late response for an old account/request.
      if (mismatch) {
        setReview({ phase: "form" });
        setReviewError(
          "The deposit service returned an operation that does not match your request. Nothing was sent."
        );
        return;
      }
      // Durable, but no quote yet: the tracker polls for instructions.
      setReview({ ...current, phase: "operation" });
      refreshIntent?.(localId);
    } catch (error) {
      if (!isCurrent()) return;
      const apiError = toApiError(error);
      if (isIntentCatalogChangedError(apiError)) void catalogState.refetch();
      // A definitive rejection created nothing; the next attempt needs a new
      // scope. Lost responses keep it so a retry replays the same operation.
      const isRetryable =
        isRetryableIntentError(apiError) && Boolean(session.get(localId));
      if (!isRetryable) abandon(session, localId);
      setReview({
        ...current,
        phase: "review",
        localId: isRetryable ? localId : newIdempotencyKey(),
      });
      setReviewError(errorMessage(error));
    } finally {
      busyRef.current = false;
    }
  }, [abandon, catalogState, preview, refreshIntent, review]);

  const isCurrentOperation = useCallback(
    (session: IntentOperations, localId: string) =>
      sessionRef.current === session &&
      "localId" in reviewRef.current &&
      reviewRef.current.localId === localId,
    []
  );

  /** One-click send from the connected EVM wallet. */
  const fund = useCallback(async () => {
    const current = reviewRef.current;
    if (current.phase !== "operation") return;
    const { session, localId } = current;
    const quoteId = session.get(localId)?.backend?.fundingInstructions?.quoteId;
    if (!quoteId) return;
    await funding.fund(session, localId, quoteId, () =>
      isCurrentOperation(session, localId)
    );
  }, [funding, isCurrentOperation]);

  /** The user paid the address from another wallet or an exchange. */
  const markSent = useCallback(() => {
    const current = reviewRef.current;
    if (current.phase !== "operation") return;
    if (markIntentSentExternally(current.session, current.localId))
      refreshIntent?.(current.localId);
  }, [refreshIntent]);

  const simulateFunding = useMemo(
    () =>
      api.env === "mock"
        ? () => {
            const current = reviewRef.current;
            if (current.phase !== "operation") return;
            simulateIntentFunding(api, current.session, current.localId);
            refreshIntent?.(current.localId);
          }
        : undefined,
    [api, refreshIntent]
  );

  /**
   * The design's one-click deposit: once the reviewed wallet can send the
   * published instructions, Confirm goes straight to the wallet prompt
   * ("Confirm In Your Wallet") instead of the deposit address screen. Asked
   * once per operation; after a rejection the user retries from the review
   * or opens the deposit address ("Pay from another wallet").
   */
  const [addressShownId, setAddressShownId] = useState<string | null>(null);
  const autoSentIds = useRef(new Set<string>());
  const reviewLocalId = "localId" in review ? review.localId : null;
  const isAddressShown =
    reviewLocalId !== null && addressShownId === reviewLocalId;
  const isWalletSend = Boolean(
    review.phase !== "form" &&
      review.phase !== "tracking" &&
      review.sourceWallet &&
      api.env !== "mock" &&
      !isAddressShown &&
      (!activeRecord?.backend?.fundingInstructions ||
        canIntentWalletSend(
          activeRecord,
          activeRecord.backend.fundingInstructions
        ))
  );
  const shouldAutoSend = Boolean(
    isWalletSend &&
      review.phase === "operation" &&
      operationView?.status === "ready" &&
      activeRecord?.fundingState === "not_started" &&
      !autoSentIds.current.has(activeRecord.localId)
  );
  useEffect(() => {
    if (!shouldAutoSend || !reviewLocalId) return;
    autoSentIds.current.add(reviewLocalId);
    void fund();
  }, [fund, reviewLocalId, shouldAutoSend]);
  const showDepositAddress = useCallback(() => {
    funding.clearError();
    setAddressShownId(reviewLocalId);
  }, [funding, reviewLocalId]);

  /**
   * Reopening Deposit Funds shows the newest committed, unfinished operation
   * of this account instead of a new form. Returns whether one was found.
   */
  const resumeActive = useCallback(() => {
    if (!intentSession) return false;
    const current = reviewRef.current;
    if (current.phase !== "form") return current.phase === "tracking";
    const active = [...intentSession.getSnapshot().records.values()]
      .filter((record) => {
        const model = toIntentWidget(record);
        return model && !model.isTerminal;
      })
      .sort((a, b) => b.createdAt - a.createdAt)[0];
    if (!active) return false;
    setReview({
      phase: "tracking",
      session: intentSession,
      localId: active.localId,
    });
    refreshIntent?.(active.localId);
    return true;
  }, [intentSession, refreshIntent]);

  const trackedModel = useMemo(
    () => (activeRecord ? toIntentWidget(activeRecord) : null),
    [activeRecord]
  );

  /** A different asset (and network) clears the amount and refund address. */
  const selectAsset = useCallback(
    (assetId: string) => {
      resetReview();
      const next = options.find((option) => option.assetId === assetId);
      if (next?.network.key !== selected?.network.key) {
        setRefundInputState("");
        setIsRefundConfirmed(false);
      }
      setSelectedAssetId(assetId);
      setAmount(undefined);
      setNetworkError(null);
    },
    [options, resetReview, selected]
  );

  const setRefundInput = useCallback((value: string) => {
    setRefundInputState(value);
    setIsRefundConfirmed(false);
  }, []);

  const switchToSource = useCallback(async () => {
    if (!network?.evmChainId) return;
    setNetworkError(null);
    try {
      await switchChainAsync({ chainId: network.evmChainId });
    } catch {
      setNetworkError(
        `Unable to switch networks. Select ${network.name} in your wallet and try again.`
      );
    }
  }, [network, switchChainAsync]);

  const resetForm = useCallback(() => {
    resetReview();
    // A running bridge deposit keeps publishing to the widget.
    closeBridgeReview();
    setAmount(undefined);
    setNetworkError(null);
  }, [closeBridgeReview, resetReview]);

  return {
    catalog: {
      status: catalogState.status,
      error: catalogState.error,
      refetch: catalogState.refetch,
      options,
      settlement,
    },
    catalogError,
    isBridgeOnly,
    selected,
    network,
    destination,
    isBridge,
    recipient,
    walletAddress,
    canWalletSend,
    sourceWallet,
    sendingWalletName,
    sourceBalance,
    holdings,
    amount,
    setAmount,
    amountError,
    slippageBps,
    setSlippageBps,
    slippageError,
    refundAddress,
    refundInput,
    setRefundInput,
    refundError,
    isRefundFromWallet,
    isRefundConfirmed,
    setIsRefundConfirmed,
    preview: preview.preview,
    previewStatus: preview.status,
    previewError,
    refetchPreview: preview.refetch,
    canReview,
    isPreparingReview,
    isWrongNetwork,
    isSwitching,
    networkError,
    sessionError,
    selectAsset,
    switchToSource,
    resetForm,
    review,
    reviewError,
    reviewNotice,
    now,
    startReview,
    confirmRequest,
    operationView,
    cancelReview: resetReview,
    activeRecord,
    trackedModel,
    hasFundingStarted,
    resumeActive,
    fund,
    markSent,
    simulateFunding,
    isWalletSend,
    isAddressShown,
    showDepositAddress,
    isFunding: Boolean(funding.busyId),
    fundingError: funding.error,
    bridgeEstimate,
    bridgeReview,
    bridgeView,
    bridgeState,
    bridgeError: bridgeState?.error ?? bridgeError,
    isBridgeBusy,
    confirmBridge,
    checkBridgeConfirmation: bridge.checkConfirmation,
    closeBridgeReview,
  };
}

export type IntentsDepositController = ReturnType<typeof useIntentsDeposit>;
