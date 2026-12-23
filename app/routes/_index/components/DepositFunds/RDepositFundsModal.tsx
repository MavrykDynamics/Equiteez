import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "@remix-run/react";
import { useAccount } from "wagmi";

import { useIntentsDeposit } from "~/hooks/useIntentsDeposit";
import CustomPopup from "~/lib/organisms/CustomPopup/CustomPopup";
import { useUserContext } from "~/providers/UserProvider/user.provider";
import { useConnectWallet } from "~/templates/ConnectWalletModal/connectWalletModal.context";
import { useEthereumContext } from "~/providers/EthereumProvider/ethereum.provider";
import { useTransactionWidget } from "~/providers/TransactionsProvider/TransactionWidgetProvider";
import { getIntentWidgetId } from "~/providers/TransactionsProvider/intentWidget";
import { toTokenSlug } from "~/lib/assets";

import { DepositModalHeader } from "./components/DepositParts";
import { IntentsBridgeReviewView } from "./components/IntentsBridgeReviewView";
import { IntentsBridgeStatusView } from "./components/IntentsBridgeStatusView";
import { IntentsFundingPanel } from "./components/IntentsFundingPanel";
import {
  IntentsPickerView,
  type IntentsPickerKind,
} from "./components/IntentsPickerView";
import { IntentsQuoteView } from "./components/IntentsQuoteView";
import { IntentsStatusView } from "./components/IntentsStatusView";
import { IntentsSubmittedView } from "./components/IntentsSubmittedView";
import { IntentsView, type IntentsFormStep } from "./components/IntentsView";
import { ReceiveView } from "./components/ReceiveView";
import styles from "./RDepositFundsModal.module.css";

type DepositTab = "intents" | "receive";

type RDepositFundsModalProps = {
  isOpen: boolean;
  onClose: () => void;
};

/**
 * Deposit Funds: "Any Network" (1Click / NEAR Intents) and "From Mavryk"
 * (receive on Mavryk). In "Any Network", USDT on the bridge chain goes
 * through the direct WrapBridge (`ethereumWallet.bridge`) with the same
 * screens: review, "Deposit Submitted", then the status.
 */
export function RDepositFundsModal({
  isOpen,
  onClose,
}: RDepositFundsModalProps) {
  const [activeTab, setActiveTab] = useState<DepositTab>("intents");
  const [intentsStep, setIntentsStep] = useState<IntentsFormStep>("wallets");
  const [picker, setPicker] = useState<IntentsPickerKind | null>(null);
  // Operation just sent from this modal: "Deposit Submitted" comes first.
  const [submittedId, setSubmittedId] = useState<string | null>(null);
  const { connector } = useAccount();
  const openConnectWallet = useConnectWallet();
  const { userAddress, isLoading, userTokensBalances } = useUserContext();
  const ethereumWallet = useEthereumContext();
  const intents = useIntentsDeposit({
    recipient: userAddress,
    ethereumWallet,
    isOpen,
  });
  const { holdDeposit, models } = useTransactionWidget();
  const mavrykAddress = userAddress ?? "";

  const closeWalletSelection = ethereumWallet.walletSelection.onClose;
  const resetIntentsForm = intents.resetForm;
  const intentsReview = intents.review;
  const isIntentsTab = activeTab === "intents";
  const isIntentsReviewOpen =
    isIntentsTab &&
    intentsReview.phase !== "form" &&
    intentsReview.phase !== "tracking";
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

  // Sent from the deposit screen (not resumed): confirm before the progress.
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

  const resumeIntent = intents.resumeActive;
  const wasOpen = useRef(isOpen);
  const resetModal = useCallback(() => {
    resetIntentsForm();
    closeWalletSelection();
    setActiveTab("intents");
    setIntentsStep("wallets");
    setPicker(null);
    setSubmittedId(null);
  }, [resetIntentsForm, closeWalletSelection]);

  const wasOpened = useRef(false);
  useEffect(() => {
    if (wasOpen.current && !isOpen) resetModal();
    // Reopening shows the active 1Click operation rather than a new form.
    if (isOpen && !wasOpened.current && resumeIntent()) setActiveTab("intents");
    wasOpened.current = isOpen;
    wasOpen.current = isOpen;
  }, [isOpen, resetModal, resumeIntent]);

  const handleTabChange = (tab: DepositTab) => {
    setActiveTab(tab);
    setPicker(null);
  };

  const handleClose = () => {
    resetModal();
    wasOpen.current = false;
    onClose();
  };

  // "Explore Assets" / "Minimize & Explore" / "Start Investing": close and go
  // to the asset list, except on an asset's trade page, where the user is
  // funding that asset and stays.
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const handleExplore = () => {
    handleClose();
    if (!pathname.startsWith("/trade/") && pathname !== "/") navigate("/");
  };

  return (
    <CustomPopup
      className={styles.modal}
      contentLabel="Deposit funds"
      contentPosition="center"
      isOpen={isOpen}
      onRequestClose={handleClose}
      overlayClassName={styles.overlay}
    >
      {bridgeReview && bridgeView === "tracking" ? (
        isBridgeSubmittedShown ? (
          <IntentsSubmittedView
            onExplore={handleExplore}
            onMinimize={handleClose}
            onViewDetails={() => setSubmittedId(null)}
          />
        ) : (
          <IntentsBridgeStatusView
            model={bridgeModel}
            onCheckConfirmation={intents.checkBridgeConfirmation}
            onClose={handleClose}
            onExplore={handleExplore}
            onStartNew={() => intents.closeBridgeReview()}
            review={bridgeReview}
            state={bridgeState}
          />
        )
      ) : bridgeReview ? (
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
      ) : trackedIntent && isSubmittedShown ? (
        <IntentsSubmittedView
          onExplore={handleExplore}
          onMinimize={handleClose}
          onViewDetails={() => setSubmittedId(null)}
        />
      ) : trackedIntent ? (
        <IntentsStatusView
          record={trackedIntent}
          model={intents.trackedModel}
          onClose={handleClose}
          onExplore={handleExplore}
          onStartNew={() => intents.cancelReview()}
        />
      ) : isIntentsReviewOpen ? (
        <IntentsQuoteView
          review={intentsReview}
          record={intents.activeRecord}
          operationView={intents.operationView}
          now={intents.now}
          error={intents.reviewError}
          notice={intents.reviewNotice}
          onConfirm={intents.confirmRequest}
          onBack={() => intents.cancelReview()}
          onClose={handleClose}
          isBackDisabled={intents.isFunding}
          walletName={connector?.name}
          isWalletSend={intents.isWalletSend}
          isFunding={intents.isFunding}
          fundingError={intents.fundingError}
          onFund={intents.fund}
          onShowAddress={intents.showDepositAddress}
          fundingSlot={
            <IntentsFundingPanel
              record={intents.activeRecord}
              isFunding={intents.isFunding}
              error={intents.fundingError}
              isWrongNetwork={intents.isWrongNetwork}
              onFund={intents.fund}
              onMarkSent={intents.markSent}
              onSimulate={intents.simulateFunding}
            />
          }
        />
      ) : isIntentsTab && picker ? (
        <IntentsPickerView
          deposit={intents}
          kind={picker}
          onClose={handleClose}
          onDone={() => setPicker(null)}
        />
      ) : (
        <div className={styles.content}>
          <DepositModalHeader
            onBack={
              isIntentsTab && intentsStep === "details"
                ? () => setIntentsStep("wallets")
                : undefined
            }
            onClose={handleClose}
            title="Deposit Funds"
          />
          {/* The design shows the method tabs on the first step only. */}
          {!(isIntentsTab && intentsStep === "details") && (
            <div
              aria-label="Deposit method"
              className={styles.tabs}
              role="tablist"
            >
              <button
                aria-selected={activeTab === "intents"}
                className={styles.tab}
                data-active={activeTab === "intents"}
                onClick={() => handleTabChange("intents")}
                role="tab"
                type="button"
              >
                Any Network
              </button>
              <button
                aria-selected={activeTab === "receive"}
                className={styles.tab}
                data-active={activeTab === "receive"}
                onClick={() => handleTabChange("receive")}
                role="tab"
                type="button"
              >
                From Mavryk
              </button>
            </div>
          )}

          {activeTab === "intents" ? (
            <IntentsView
              deposit={intents}
              ethereumWallet={ethereumWallet}
              isMavrykBusy={isLoading}
              onConnectMavryk={() => openConnectWallet()}
              onOpenPicker={setPicker}
              onReview={intents.startReview}
              onStepChange={setIntentsStep}
              receiveBalance={receiveBalance}
              reviewError={intents.reviewError ?? intents.sessionError}
              step={intentsStep}
              walletIcon={connector?.icon}
              walletName={connector?.name}
            />
          ) : (
            <ReceiveView mavrykAddress={mavrykAddress} />
          )}
        </div>
      )}
    </CustomPopup>
  );
}
