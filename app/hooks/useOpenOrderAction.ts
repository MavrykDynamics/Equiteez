import { useCallback, useEffect, useMemo, useState } from "react";

import type { OpenOrderItemType } from "~/lib/apis/rwa/orders/orders.types";
import type { RIconName } from "~/lib/atoms/RIcon";
import type { ContractActionSuccessMetadata } from "~/contracts/actions.type";
import { useContractAction } from "~/contracts/hooks/useContractAction";
import {
  orderbookCancelOrder,
  orderbookProcessRefund,
} from "~/contracts/orderbook.contract";
import {
  FreshnessSource,
  useFreshQueryInvalidation,
} from "~/lib/apis/rwa/freshness";
import {
  STATUS_CONFIRMING,
  STATUS_ERROR,
  STATUS_PENDING,
  STATUS_SUCCESS,
} from "~/lib/ui/use-status-flag";
import { useGasPayment } from "~/providers/GasPaymentProvider/GasPaymentProvider";
import { useActionAvailability } from "~/providers/WalletProvider/useActionAvailability";

import { useOrderbookExecution } from "./useOrderbookExecution";

type UseOpenOrderActionOptions = {
  assetSymbol: string;
  onAfterAction?: () => Promise<unknown> | void;
  order: OpenOrderItemType;
};

function getContractOrderType(side: string): "BUY" | "SELL" {
  return side.toLowerCase().includes("buy") ? "BUY" : "SELL";
}

export function useOpenOrderAction({
  assetSymbol,
  onAfterAction,
  order,
}: UseOpenOrderActionOptions) {
  const invalidateFreshQueries = useFreshQueryInvalidation();
  const [isPopupOpen, setIsPopupOpen] = useState(false);
  const contractActionArgs = useMemo(
    () => ({
      orderbookContractAddress: order.orderbook_address,
      orderId: order.order_id,
      orderType: getContractOrderType(order.side),
    }),
    [order.order_id, order.orderbook_address, order.side]
  );

  const handleAfterAction = useCallback(
    (metadata: ContractActionSuccessMetadata) => {
      setIsPopupOpen(false);
      void Promise.all([
        invalidateFreshQueries("fetchWalletOpenOrders", {
          level: metadata.confirmation?.level,
          source: FreshnessSource.Orderbook,
        }),
        invalidateFreshQueries("fetchWalletActivitySummary", {
          level: metadata.confirmation?.level,
          source: FreshnessSource.Orderbook,
        }),
      ]);
      void onAfterAction?.();
    },
    [invalidateFreshQueries, onAfterAction]
  );

  const { invokeAction: invokeCancelOrder, status: cancelStatus } =
    useContractAction(
      orderbookCancelOrder,
      contractActionArgs,
      undefined,
      {
        success: {
          title: "Cancellation Requested",
          message:
            "Your cancellation transaction was confirmed. You'll receive a notification when the order is updated.",
        },
      },
      { onSuccess: handleAfterAction, action: "orderbook.cancel" }
    );
  const { invokeAction: invokeRefundOrder, status: refundStatus } =
    useContractAction(
      orderbookProcessRefund,
      contractActionArgs,
      undefined,
      {
        success: {
          title: "Refund Request Confirmed",
          message:
            "Your refund transaction was confirmed. You'll receive a notification when the refund is processed.",
        },
      },
      { onSuccess: handleAfterAction, action: "orderbook.refund" }
    );

  const isRefundAction = !order.can_cancel;
  const activeActionStatus = isRefundAction ? refundStatus : cancelStatus;
  const { method } = useGasPayment();
  const availability = useActionAvailability(
    isRefundAction ? "orderbook.refund" : "orderbook.cancel",
    // Not known yet: the popup waits for it
    method ?? "gasless"
  );
  const unavailableReason = availability.isAllowed
    ? undefined
    : availability.reason;

  useEffect(() => {
    if (
      activeActionStatus === STATUS_SUCCESS ||
      activeActionStatus === STATUS_ERROR
    ) {
      setIsPopupOpen(false);
    }
  }, [activeActionStatus]);

  const execution = useOrderbookExecution({
    request: isRefundAction
      ? {
          kind: "process_refund",
          orderbookAddress: order.orderbook_address,
          orders: [
            {
              orderId: contractActionArgs.orderId,
              orderType: contractActionArgs.orderType,
            },
          ],
        }
      : {
          kind: "cancel_orders",
          orderbookAddress: order.orderbook_address,
          orders: [
            {
              orderbookAddress: order.orderbook_address,
              orderId: contractActionArgs.orderId,
              orderType: contractActionArgs.orderType,
            },
          ],
        },
    // The order itself: its state changes while the action is processed
    inputKey: `${order.orderbook_address}:${order.side}:${order.order_id}`,
    isActive: isPopupOpen,
    invokeDirect: isRefundAction ? invokeRefundOrder : invokeCancelOrder,
    onConfirmed: () => handleAfterAction({ confirmation: null }),
  });

  const handleOrderAction = async () => {
    await execution.execute();
    // An MVRK transaction closes the popup by its status
    if (method === "gasless") setIsPopupOpen(false);
  };

  return {
    actionIcon: (isRefundAction ? "refund" : "trash") as RIconName,
    actionLabel: isRefundAction
      ? `Request refund for ${assetSymbol} order`
      : `Cancel ${assetSymbol} order`,
    handleClosePopup: () => setIsPopupOpen(false),
    handleOpenPopup: () => {
      if (!unavailableReason) setIsPopupOpen(true);
    },
    handleOrderAction,
    isPopupOpen,
    popupDescription: isRefundAction
      ? "Claim the unrefunded remainder from this closed order."
      : "Are you sure you want to cancel your order?",
    popupSubmitLabel: isRefundAction ? "Claim Refund" : "Cancel Order",
    popupTitle: isRefundAction ? "Confirm Refund" : "Cancel Open Order",
    /** Gas Credits cannot pay for this now, with the way out */
    popupNotice: execution.unavailable,
    popupError: execution.blocker,
    isSubmitDisabled:
      execution.isWaiting ||
      Boolean(execution.unavailable || execution.blocker),
    isSubmitting:
      execution.isBusy ||
      activeActionStatus === STATUS_PENDING ||
      activeActionStatus === STATUS_CONFIRMING,
    /** Why the connected wallet cannot cancel/refund; undefined when it can */
    unavailableReason,
  };
}
