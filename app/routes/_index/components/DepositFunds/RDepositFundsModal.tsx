import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { generatePath, useLocation, useNavigate } from "@remix-run/react";
import clsx from "clsx";
import { useAccount } from "wagmi";

import { ROUTES } from "~/consts";
import { useIsMobileViewport } from "~/hooks/useIsMobileViewport";
import { PHONE_MAX_WIDTH } from "~/hooks/useWindowDimensions";
import { useIntentsDeposit } from "~/hooks/useIntentsDeposit";
import { isIntentBridgeOption } from "~/lib/intents/intentBridge";
import { fromRawAmount } from "~/lib/intents/intentCatalog";
import { RPopupHeader } from "~/lib/molecules/RPopupHeader";
import CustomPopup from "~/lib/organisms/CustomPopup/CustomPopup";
import { useUserContext } from "~/providers/UserProvider/user.provider";
import { useConnectWallet } from "~/templates/ConnectWalletModal/connectWalletModal.context";
import { useEthereumContext } from "~/providers/EthereumProvider/ethereum.provider";
import { useTransactionWidget } from "~/providers/TransactionsProvider/TransactionWidgetProvider";
import { getIntentWidgetId } from "~/providers/TransactionsProvider/intentWidget";
import { toTokenSlug } from "~/lib/assets";

import { IntentsBridgeReviewView } from "./components/IntentsBridgeReviewView";
import { IntentsBridgeStatusView } from "./components/IntentsBridgeStatusView";
import { IntentsConnectView } from "./components/IntentsConnectView";
import { IntentsFundingPanel } from "./components/IntentsFundingPanel";
import {
  IntentsPickerView,
  type IntentsPickerKind,
} from "./components/IntentsPickerView";
import { IntentsQuoteView } from "./components/IntentsQuoteView";
import { IntentsStatusView } from "./components/IntentsStatusView";
import { IntentsSubmittedView } from "./components/IntentsSubmittedView";
import { IntentsView, type IntentsFormStep } from "./components/IntentsView";
import { MavrykWalletNotice } from "./components/MavrykWalletNotice";
import { ReceiveView } from "./components/ReceiveView";
import { useReviewRepricing } from "./components/useReviewRepricing";
import styles from "./RDepositFundsModal.module.css";
import { usePopupViewAnimation } from "./usePopupViewAnimation";

type DepositTab = "intents" | "receive";

/** Screens in the order they follow each other, for the motion between them. */
const viewOrder = [
  "wallets",
  "receive",
  "connect",
  "details",
  "external",
  "picker",
  "review",
  "address",
  "submitted",
  "status",
] as const;
type DepositView = (typeof viewOrder)[number];

type RDepositFundsModalProps = {
  isOpen: boolean;
  onClose: () => void;
};

/**
 * Deposit Funds: "Any Network" (1Click / NEAR Intents) and "From Mavryk"
 * (receive on Mavryk). In "Any Network", USDT on the bridge chain goes
 * through the direct WrapBridge (`ethereumWallet.bridge`) with the same
 * screens: review, "Deposit Submitted", then the status. Steps, picks and
 * motion live here; `useIntentsDeposit` owns the deposit itself.
 */
export function RDepositFundsModal({
  isOpen,
  onClose,
}: RDepositFundsModalProps) {
  const [activeTab, setActiveTab] = useState<DepositTab>("intents");
  const [intentsStep, setIntentsStep] = useState<IntentsFormStep>("wallets");
  // Where "Connect A Wallet" and the external form return to.
  const [originStep, setOriginStep] = useState<"wallets" | "details">(
    "wallets"
  );
  // The deposit hook always has an asset selected; it is shown as a choice
  // only after a pick, and each of the two forms has its own pick.
  const [pickedIn, setPickedIn] = useState<"details" | "external">("details");
  const [isTokenPicked, setIsTokenPicked] = useState(false);
  const [coin, setCoin] = useState<string | null>(null);
  // Phones connect in RainbowKit's modal, which opens only while no wallet is
  // connected: "requested" waits for that, "open" for the new wallet.
  const [phoneConnect, setPhoneConnect] = useState<"requested" | "open" | null>(
    null
  );
  const isPhone = useIsMobileViewport(PHONE_MAX_WIDTH);
  const [picker, setPicker] = useState<IntentsPickerKind | null>(null);
  // Operation just sent from this modal: "Deposit Submitted" comes first.
  const [submittedId, setSubmittedId] = useState<string | null>(null);
  const { connector } = useAccount();
  const openConnectWallet = useConnectWallet();
  const { userAddress, isLoading, userTokensBalances } = useUserContext();
  const ethereumWallet = useEthereumContext();
  const isExternal = intentsStep === "external";
  // "Send From External Wallet" pays a deposit address: the connected EVM
  // wallet neither sends nor receives refunds there.
  const depositWallet = useMemo(
    () =>
      isExternal
        ? { ...ethereumWallet, userAddress: null, isConnected: false }
        : ethereumWallet,
    [ethereumWallet, isExternal]
  );
  const intents = useIntentsDeposit({
    recipient: userAddress,
    ethereumWallet: depositWallet,
    isOpen,
  });
  const { frozenReview, changeSlippage, cancelRepricing } =
    useReviewRepricing(intents);
  const { holdDeposit, models } = useTransactionWidget();
  const mavrykAddress = userAddress ?? "";

  const resetEthereumError = ethereumWallet.resetError;
  const resetIntentsForm = intents.resetForm;
  const intentsReview = intents.review;
  const isIntentsTab = activeTab === "intents";
  // While a changed price protection is priced, its old review stays.
  const quoteReview = !isIntentsTab
    ? null
    : intentsReview.phase === "form"
      ? frozenReview
      : intentsReview.phase === "tracking"
        ? null
        : intentsReview;
  const trackedIntent =
    isIntentsTab && intentsReview.phase === "tracking"
      ? intents.activeRecord
      : undefined;
  const destination = intents.destination;
  const receiveBalance = useMemo(
    () =>
      destination && userTokensBalances
        ? (userTokensBalances[
            toTokenSlug(destination.tokenAddress, destination.tokenId)
          ] ?? userTokensBalances[destination.tokenAddress])
        : undefined,
    [destination, userTokensBalances]
  );

  // Sent from this modal: confirm before the progress.
  const previousPhase = useRef(intentsReview.phase);
  useEffect(() => {
    if (
      previousPhase.current === "operation" &&
      intentsReview.phase === "tracking"
    )
      setSubmittedId(intentsReview.localId);
    previousPhase.current = intentsReview.phase;
  }, [intentsReview]);
  const isSubmittedShown = Boolean(
    trackedIntent &&
      trackedIntent.localId === submittedId &&
      (trackedIntent.fundingState === "broadcast" ||
        trackedIntent.fundingState === "confirmed" ||
        trackedIntent.fundingState === "external")
  );
  // While the modal shows a committed operation, its widget card is held.
  const heldIntentId =
    isOpen &&
    "localId" in intentsReview &&
    (intentsReview.phase === "tracking" || intents.hasFundingStarted)
      ? getIntentWidgetId(intentsReview)
      : null;
  useEffect(
    () => (heldIntentId ? holdDeposit(heldIntentId) : undefined),
    [heldIntentId, holdDeposit]
  );

  // Direct bridge deposit: review until the lock is broadcast, then status.
  const bridgeReview = isIntentsTab ? intents.bridgeReview : null;
  const bridgeView = bridgeReview ? intents.bridgeView : null;
  const bridgeState = intents.bridgeState;
  const bridgeOperationId = bridgeState?.operationId ?? null;
  const bridgeModel = useMemo(
    () =>
      bridgeOperationId
        ? (models.find((model) => model.operationId === bridgeOperationId) ??
          null)
        : null,
    [bridgeOperationId, models]
  );
  const previousBridgeView = useRef(bridgeView);
  useEffect(() => {
    if (
      previousBridgeView.current === "review" &&
      bridgeView === "tracking" &&
      bridgeOperationId
    )
      setSubmittedId(bridgeOperationId);
    previousBridgeView.current = bridgeView;
  }, [bridgeOperationId, bridgeView]);
  const isBridgeSubmittedShown = Boolean(
    bridgeView === "tracking" &&
      bridgeOperationId &&
      bridgeOperationId === submittedId &&
      !bridgeState?.error
  );
  // The widget card waits while the modal shows the running deposit.
  const heldBridgeId =
    isOpen &&
    bridgeOperationId &&
    (bridgeView === "tracking" || intents.isBridgeBusy)
      ? bridgeOperationId
      : null;
  useEffect(
    () => (heldBridgeId ? holdDeposit(heldBridgeId) : undefined),
    [heldBridgeId, holdDeposit]
  );

  // A Solana, NEAR, Aptos or Bitcoin wallet connected earlier would send by
  // itself after Confirm; the external form always shows the address.
  const { isWalletSend, showDepositAddress } = intents;
  useEffect(() => {
    if (isExternal && isWalletSend) showDepositAddress();
  }, [isExternal, isWalletSend, showDepositAddress]);

  const wasOpen = useRef(isOpen);
  const resetModal = useCallback(() => {
    cancelRepricing();
    resetIntentsForm();
    setIntentsStep("wallets");
    setOriginStep("wallets");
    setIsTokenPicked(false);
    setCoin(null);
    setPhoneConnect(null);
    setPicker(null);
    setSubmittedId(null);
    resetEthereumError();
    setActiveTab("intents");
  }, [cancelRepricing, resetEthereumError, resetIntentsForm]);

  // Opening always starts a new deposit at step 1; a deposit already sent is
  // followed by its widget card.
  useEffect(() => {
    if (wasOpen.current && !isOpen) resetModal();
    wasOpen.current = isOpen;
  }, [isOpen, resetModal]);

  const handleTabChange = (tab: DepositTab) => {
    setActiveTab(tab);
    setPicker(null);
  };

  const handleClose = () => {
    resetModal();
    wasOpen.current = false;
    onClose();
  };

  /** Opens one of the two forms; a pick of the other one is dropped. */
  const setIntentsAmount = intents.setAmount;
  const openForm = useCallback(
    (step: "details" | "external", isKeepingPick = false) => {
      if (step !== pickedIn && !isKeepingPick) {
        setIsTokenPicked(false);
        setCoin(null);
        setIntentsAmount(undefined);
      }
      setPickedIn(step);
      setIntentsStep(step);
    },
    [pickedIn, setIntentsAmount]
  );
  const { isConnected: isWalletConnected, connect: openPhoneWallets } =
    ethereumWallet;
  useEffect(() => {
    if (phoneConnect === "requested" && !isWalletConnected) {
      setPhoneConnect("open");
      openPhoneWallets();
    } else if (phoneConnect === "open" && isWalletConnected) {
      setPhoneConnect(null);
      openForm("details");
    }
  }, [isWalletConnected, openForm, openPhoneWallets, phoneConnect]);

  /** Always the wallet list: the connected one may not be the one to pay with. */
  const handleConnectWallet = () => {
    if (!isPhone) {
      setOriginStep(intentsStep === "details" ? "details" : "wallets");
      setIntentsStep("connect");
      return;
    }
    setIntentsStep("wallets");
    setPhoneConnect("requested");
    if (isWalletConnected) void ethereumWallet.signOut();
  };
  const handleSendExternal = (isKeepingPick = false) => {
    if (intentsStep !== "connect")
      setOriginStep(intentsStep === "details" ? "details" : "wallets");
    const symbol =
      isKeepingPick && !isIntentBridgeOption(intents.selected)
        ? intents.selected?.asset.symbol
        : undefined;
    openForm("external", Boolean(symbol));
    if (symbol) setCoin(symbol);
  };
  const handleCoinChange = (symbol: string) => {
    if (symbol === coin) return;
    setCoin(symbol);
    setIsTokenPicked(false);
    intents.setAmount(undefined);
  };

  /**
   * Another coin or network on the deposit address screen. The address takes
   * only the deposit it was made for, so that one is dropped, as with the
   * back arrow, and the external form goes on with the new pick. A shown
   * address stays watched until it expires, in case it was paid.
   */
  const addressOption = quoteReview?.option;
  const openPickedForm = (symbol: string) => {
    if (intentsStep === "details") setOriginStep("details");
    openForm("external", true);
    setCoin(symbol);
  };
  const handleAddressCoinChange = (symbol: string) => {
    if (symbol === addressOption?.asset.symbol) return;
    cancelRepricing();
    intents.cancelReview();
    intents.setAmount(undefined);
    setIsTokenPicked(false);
    openPickedForm(symbol);
  };
  const handleAddressNetworkChange = (assetId: string) => {
    const next = intents.catalog.options.find(
      (option) => option.assetId === assetId
    );
    if (!next || assetId === addressOption?.assetId) return;
    const { amount } = intents;
    cancelRepricing();
    intents.selectAsset(assetId);
    // The same coin on another network: the amount still means the same.
    if (next.asset.symbol === addressOption?.asset.symbol)
      intents.setAmount(amount);
    setIsTokenPicked(true);
    openPickedForm(next.asset.symbol);
  };
  const handleBack =
    !isIntentsTab || intentsStep === "wallets"
      ? undefined
      : () =>
          isExternal && originStep === "details"
            ? openForm("details")
            : setIntentsStep("wallets");

  // "Explore All Assets" / "Minimize & Explore" / "Start Investing": close
  // and go to the asset list, except on an asset's trade page, where the user
  // is funding that asset and stays.
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const handleExplore = () => {
    handleClose();
    if (!pathname.startsWith("/trade/") && pathname !== "/") navigate("/");
  };
  const handleInvest = (address: string) => {
    handleClose();
    navigate(generatePath(ROUTES.trade, { address }));
  };

  const isAddressShown =
    intents.operationView?.status === "ready" && !intents.isWalletSend;
  const view: DepositView =
    bridgeReview && bridgeView === "tracking"
      ? isBridgeSubmittedShown
        ? "submitted"
        : "status"
      : bridgeReview
        ? "review"
        : trackedIntent
          ? isSubmittedShown
            ? "submitted"
            : "status"
          : quoteReview
            ? isAddressShown
              ? "address"
              : "review"
            : !isIntentsTab
              ? "receive"
              : picker
                ? "picker"
                : intentsStep;
  const contentRef = usePopupViewAnimation(view, viewOrder.indexOf(view));

  let content: ReactNode;
  if (view === "submitted")
    content = (
      <IntentsSubmittedView
        amount={
          bridgeReview
            ? bridgeReview.amount
            : trackedIntent?.expectedDestinationAmount
              ? fromRawAmount(
                  trackedIntent.expectedDestinationAmount,
                  trackedIntent.destination.decimals
                )
              : null
        }
        onExplore={handleExplore}
        onInvest={handleInvest}
        onMinimize={handleClose}
        onViewDetails={() => setSubmittedId(null)}
      />
    );
  else if (bridgeReview && bridgeView === "tracking")
    content = (
      <IntentsBridgeStatusView
        model={bridgeModel}
        onCheckConfirmation={intents.checkBridgeConfirmation}
        onClose={handleClose}
        onExplore={handleExplore}
        review={bridgeReview}
        state={bridgeState}
      />
    );
  else if (bridgeReview)
    content = (
      <IntentsBridgeReviewView
        error={intents.bridgeError}
        fee={intents.bridgeEstimate.fee}
        feeSymbol={intents.bridgeEstimate.symbol}
        onBack={() => intents.closeBridgeReview()}
        onCheckConfirmation={intents.checkBridgeConfirmation}
        onClose={handleClose}
        onConfirm={intents.confirmBridge}
        review={bridgeReview}
        state={bridgeState}
        walletName={connector?.name}
      />
    );
  else if (trackedIntent)
    content = (
      <IntentsStatusView
        model={intents.trackedModel}
        onClose={handleClose}
        onExplore={handleExplore}
        record={trackedIntent}
      />
    );
  else if (quoteReview)
    content = (
      <IntentsQuoteView
        error={intents.reviewError}
        fundingError={intents.fundingError}
        fundingSlot={
          <IntentsFundingPanel
            error={intents.fundingError}
            isFunding={intents.isFunding}
            isWrongNetwork={intents.isWrongNetwork}
            onFund={intents.fund}
            onMarkSent={intents.markSent}
            onSimulate={intents.simulateFunding}
            record={intents.activeRecord}
          />
        }
        isExternal={isExternal}
        isFunding={intents.isFunding}
        isRateChanged={Boolean(intents.reviewNotice)}
        isRepricing={intentsReview.phase === "form"}
        isWalletSend={intents.isWalletSend}
        now={intents.now}
        onBack={() => {
          cancelRepricing();
          intents.cancelReview();
        }}
        onClose={handleClose}
        onConfirm={intents.confirmRequest}
        onFund={intents.fund}
        onSlippageChange={changeSlippage}
        operationView={intents.operationView}
        record={intents.activeRecord}
        review={quoteReview}
        slippageBps={intents.slippageBps}
        sourcePick={{
          options: intents.catalog.options,
          // No other coins to offer, or the wallet is already asked to send.
          disabled:
            intents.isBridgeOnly ||
            intents.isFunding ||
            intents.hasFundingStarted,
          onCoinChange: handleAddressCoinChange,
          onNetworkChange: handleAddressNetworkChange,
        }}
        walletName={connector?.name}
      />
    );
  else if (isIntentsTab && picker)
    content = (
      <IntentsPickerView
        deposit={intents}
        kind={picker}
        onClose={handleClose}
        onDone={() => setPicker(null)}
      />
    );
  else if (isIntentsTab && intentsStep === "connect")
    content = (
      <IntentsConnectView
        ethereumWallet={ethereumWallet}
        onClose={() => setIntentsStep(originStep)}
        onConnected={() => openForm("details")}
        onSendExternal={() => handleSendExternal()}
      />
    );
  else
    content = (
      <div className={styles.content}>
        <RPopupHeader
          onBack={handleBack}
          onClose={handleClose}
          title={
            isIntentsTab && isExternal
              ? "Send From External Wallet"
              : "Deposit Funds"
          }
        />
        {/* The design shows the method tabs on the first step only. */}
        {(!isIntentsTab || intentsStep === "wallets") && (
          <div
            aria-label="Deposit method"
            className={styles.tabs}
            role="tablist"
          >
            {(
              [
                ["intents", "Any Network"],
                ["receive", "From Mavryk"],
              ] as const
            ).map(([tab, label]) => (
              <button
                aria-selected={activeTab === tab}
                className={styles.tab}
                data-active={activeTab === tab}
                key={tab}
                onClick={() => handleTabChange(tab)}
                role="tab"
                type="button"
              >
                {label}
              </button>
            ))}
          </div>
        )}

        {!isIntentsTab ? (
          mavrykAddress ? (
            <ReceiveView mavrykAddress={mavrykAddress} />
          ) : (
            <div role="tabpanel">
              <MavrykWalletNotice
                isBusy={isLoading}
                onConnect={() => openConnectWallet()}
              />
            </div>
          )
        ) : intentsStep === "connect" ? null : (
          <IntentsView
            coin={coin}
            deposit={intents}
            ethereumWallet={ethereumWallet}
            isMavrykBusy={isLoading}
            isTokenPicked={isTokenPicked}
            onCoinChange={handleCoinChange}
            onConnectMavryk={() => openConnectWallet()}
            onConnectWallet={handleConnectWallet}
            onOpenPicker={setPicker}
            onReview={intents.startReview}
            onSendExternal={handleSendExternal}
            onTokenPicked={() => setIsTokenPicked(true)}
            receiveBalance={receiveBalance}
            reviewError={intents.reviewError ?? intents.sessionError}
            step={intentsStep}
            walletIcon={connector?.icon}
            walletName={connector?.name}
          />
        )}
      </div>
    );

  return (
    <CustomPopup
      className={clsx(styles.modal, view === "connect" && styles.wide)}
      contentLabel="Deposit funds"
      contentPosition="center"
      contentRef={contentRef}
      isOpen={isOpen}
      onRequestClose={handleClose}
      overlayClassName={styles.overlay}
    >
      {content}
    </CustomPopup>
  );
}
