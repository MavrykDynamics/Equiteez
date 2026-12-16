import { useEffect, useRef, useState } from "react";
import clsx from "clsx";
import { Link } from "@remix-run/react";

import { ROUTES } from "~/consts";
import { RIcon } from "~/lib/atoms/RIcon";
import { RText } from "~/lib/atoms/RTypography/RText";
import CustomPopup from "~/lib/organisms/CustomPopup/CustomPopup";
import { useIsMobileViewport } from "~/lib/organisms/OrderBookPopup/OrderBookPopup";
import { useNotificationsContext } from "~/providers/NotificationsProvider/NotificationsProvider";

import styles from "./NotificationsPanel.module.css";

/** --media-phone-max: the panel is a modal under the top bar */
const PHONE_BREAKPOINT = 670;

type NotificationsPanelProps = {
  isOpen: boolean;
  onClose: () => void;
};

export function formatNotificationDate(date: string) {
  const parsedDate = new Date(date);

  if (Number.isNaN(parsedDate.getTime())) {
    return date;
  }

  return new Intl.DateTimeFormat("en", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(parsedDate);
}

export function NotificationsPanel({
  isOpen,
  onClose,
}: NotificationsPanelProps) {
  const { isNotificationsLoading, notifications } = useNotificationsContext();
  const panelRef = useRef<HTMLElement | null>(null);
  // In the header, so the modal can start under it
  const anchorRef = useRef<HTMLSpanElement | null>(null);
  const isPhone = useIsMobileViewport(PHONE_BREAKPOINT);
  const [modalTop, setModalTop] = useState(0);

  useEffect(() => {
    if (!isOpen || !isPhone) {
      return;
    }

    const header = anchorRef.current?.closest("header");

    if (!header) {
      console.error("NotificationsPanel: no header above the panel");
      return;
    }

    setModalTop(Math.max(0, header.getBoundingClientRect().bottom));
  }, [isOpen, isPhone]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen || isPhone) {
      return;
    }

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target;

      if (!(target instanceof Node) || panelRef.current?.contains(target)) {
        return;
      }

      onClose();
    };

    document.addEventListener("pointerdown", handlePointerDown, true);
    return () =>
      document.removeEventListener("pointerdown", handlePointerDown, true);
  }, [isOpen, isPhone, onClose]);

  const content = (
    <>
      <div className={styles.header}>
        <RText size="body-sm" weight="medium">
          Notifications
        </RText>
        <Link
          className={styles.viewAll}
          onClick={onClose}
          to={ROUTES.portfolioNotifications}
        >
          <RText color="neutral-700" size="body-s">
            View All
          </RText>
        </Link>
      </div>

      <div className={styles.list}>
        {notifications.length ? (
          notifications.map((notification) => (
            <Link
              className={clsx(
                styles.notification,
                !notification.isRead && styles.unread
              )}
              key={notification.id}
              onClick={onClose}
              to={ROUTES.portfolioNotifications}
            >
              <span className={styles.notificationContent}>
                <span className={styles.titleLine}>
                  <RText size="body-sm" weight="medium">
                    {notification.title}
                  </RText>
                  {!notification.isRead ? (
                    <span
                      aria-label="Unread"
                      className={styles.unreadIndicator}
                    />
                  ) : null}
                </span>
                <RText
                  className={styles.description}
                  color="neutral-500"
                  size="body-sm"
                >
                  {notification.description}
                </RText>
              </span>
              <RText className={styles.date} color="neutral-500" size="body-sm">
                {formatNotificationDate(notification.date)}
              </RText>
            </Link>
          ))
        ) : !isNotificationsLoading ? (
          <div className={styles.empty}>
            <RText color="neutral-700" size="body-sm">
              No notifications yet
            </RText>
          </div>
        ) : null}
        {isNotificationsLoading ? (
          <div
            aria-label="Loading notifications"
            className={styles.loadingOverlay}
            role="status"
          >
            <RIcon name="loading" size="medium" />
          </div>
        ) : null}
      </div>
    </>
  );

  // Phones (Figma 8786:12354): a modal under the top bar, the page and the
  // bottom navigation dimmed, page scroll locked, focus kept inside
  if (isPhone) {
    return (
      <>
        <span hidden ref={anchorRef} />
        <CustomPopup
          className={styles.modal}
          contentLabel="Notifications"
          isOpen={isOpen}
          onRequestClose={onClose}
          overlayClassName={styles.overlay}
          style={{ overlay: { top: modalTop } }}
        >
          {content}
        </CustomPopup>
      </>
    );
  }

  if (!isOpen) {
    return null;
  }

  return (
    <section
      aria-label="Notifications"
      className={styles.panel}
      ref={panelRef}
      role="dialog"
    >
      {content}
    </section>
  );
}
