import { useCallback } from "react";

import { useNotificationsContext } from "~/providers/NotificationsProvider/NotificationsProvider";
import {
  NotifierChannel,
  NotifierWalletEvent,
} from "~/providers/NotificationsProvider/notifications.const";
import type { NotifierEventFrame } from "~/providers/NotificationsProvider/notifications.types";
import { useNotifierChannel } from "~/providers/NotificationsProvider/hooks/useNotifierChannel";

export const NotificationsDataNotifierListener = () => {
  const { refetchNotifications } = useNotificationsContext();

  const handleWalletEvent = useCallback(
    (frame: NotifierEventFrame) => {
      // The inbox stores no row for a 1Click deposit: nothing to refetch.
      if (frame.event_type === NotifierWalletEvent.IntentOperationUpdated)
        return;

      void refetchNotifications();
    },
    [refetchNotifications]
  );

  useNotifierChannel(NotifierChannel.Wallet, handleWalletEvent);

  return null;
};
