import { RTabSwitcher } from "~/lib/organisms/RTabSwitcher";
import { useEffect, useMemo, useRef } from "react";
import { ROUTES } from "~/consts";
import { useNavigate } from "@remix-run/react";
import styles from "./styles.module.css";
import { RHeading } from "~/lib/atoms/RTypography/RHeading";
import { DepositFunds } from "~/routes/_index/components/DepositFunds/DepositFunds";
import { WithdrawFunds } from "./WithdrawFunds";
import { useNotificationsContext } from "~/providers/NotificationsProvider/NotificationsProvider";
import { useUserContext } from "~/providers/UserProvider/user.provider";
import { getTrimmedHash } from "~/lib/utils";
import { useKycStatus } from "~/lib/kyc/useKycStatus";
import { KycBadge } from "./KycBadge";

export function WelcomeBlock({ activeTab }: { activeTab: string }) {
  const navigate = useNavigate();
  const { userAddress } = useUserContext();
  const { unreadNotificationsCount } = useNotificationsContext();
  const kycStatus = useKycStatus();
  const tabsRef = useRef<HTMLDivElement>(null);

  // Phones: the tab strip scrolls sideways; bring the active tab into view
  // (Figma "mobile – Wallet" opens scrolled to Wallet). No vertical scroll.
  useEffect(() => {
    const selected = tabsRef.current?.querySelector<HTMLElement>(
      '[aria-selected="true"]'
    );
    const strip = selected?.closest<HTMLElement>(`.${styles.tabs}`);

    if (!selected || !strip || strip.scrollWidth <= strip.clientWidth) return;

    const stripBox = strip.getBoundingClientRect();
    const tabBox = selected.getBoundingClientRect();
    const padding = parseFloat(getComputedStyle(strip).paddingRight) || 0;

    if (tabBox.right > stripBox.right - padding) {
      strip.scrollLeft += tabBox.right - stripBox.right + padding;
    } else if (tabBox.left < stripBox.left + padding) {
      strip.scrollLeft -= stripBox.left + padding - tabBox.left;
    }
  }, [activeTab]);

  const tabs = useMemo(
    () => [
      {
        id: ROUTES.portfolio,
        label: "Overview",
      },
      // {
      //   id: ROUTES.portfolioDividends,
      //   label: "Dividends",
      // },
      {
        id: ROUTES.portfolioActivity,
        label: "Activity",
      },
      {
        id: ROUTES.portfolioNotifications,
        label: "Notifications",
        count: unreadNotificationsCount || undefined,
        type: "notification" as const,
      },
      {
        id: ROUTES.portfolioWallet,
        label: "Account",
      },
    ],
    [unreadNotificationsCount]
  );

  return (
    <div className={styles.wrapper}>
      <div className={styles.welcome}>
        <div className={styles.identity}>
          <RHeading className={styles.title} weight="medium" size="h5">
            Welcome, {getTrimmedHash(userAddress ?? "")}
          </RHeading>
          <KycBadge status={kycStatus} />
        </div>
        <div className={styles.actions}>
          <DepositFunds />
          <WithdrawFunds />
        </div>
      </div>
      <div className={styles.tabsHolder} ref={tabsRef}>
        <RTabSwitcher
          activeTabId={activeTab}
          className={styles.tabs}
          ariaLabel="Portfolio tabs"
          onChange={(id) => {
            navigate(id);
          }}
          tabs={tabs}
        />
      </div>
    </div>
  );
}
