import { NavLink, useLocation, useNavigation } from "@remix-run/react";
import clsx from "clsx";
import { useState } from "react";

import { RIcon } from "~/lib/atoms/RIcon";
import { RText } from "~/lib/atoms/RTypography/RText";
import { useAssetsContext } from "~/providers/AssetsProvider/assets.provider";

import {
  getRHeaderNavigationItems,
  isRHeaderNavigationItemActiveAt,
} from "./navigationItems";
import styles from "./RBottomNavigation.module.css";

/**
 * Figma "TabBar" (6053:44870): the selected tab sits on a grey pill with a
 * filled icon. Like Instagram's tab bar, a tapped tab's icon shrinks while
 * pressed and pops into its filled version once the tab is selected; the
 * pill fades in. Only a tap animates: landing on a page doesn't. The tab
 * switches on the tap itself, while the page still loads.
 */
export function RBottomNavigation() {
  const { assets } = useAssetsContext();
  const { pathname } = useLocation();
  const navigation = useNavigation();
  // Where a tap is taking the app, else where it is
  const activePathname = navigation.location?.pathname ?? pathname;
  const [tappedLabel, setTappedLabel] = useState<string | null>(null);
  const navigationItems = getRHeaderNavigationItems(assets[0]?.address).sort(
    (firstItem, secondItem) => {
      const mobileNavigationOrder = ["Trade", "Discover", "Portfolio"];

      return (
        mobileNavigationOrder.indexOf(firstItem.mobileLabel) -
        mobileNavigationOrder.indexOf(secondItem.mobileLabel)
      );
    }
  );

  return (
    <nav aria-label="Mobile navigation" className={styles.navigation}>
      <div className={styles.inner}>
        {navigationItems.map((navigationItem) => {
          const { mobileActiveIcon, mobileIcon, mobileLabel, to } =
            navigationItem;

          const isItemActive = isRHeaderNavigationItemActiveAt(
            navigationItem,
            activePathname
          );

          return (
            <NavLink
              className={clsx(
                styles.navItem,
                isItemActive && styles.navItemActive
              )}
              key={mobileLabel}
              onClick={() => setTappedLabel(mobileLabel)}
              to={to}
            >
              <span className={styles.iconSlot}>
                <RIcon
                  aria-hidden="true"
                  className={clsx(
                    isItemActive &&
                      tappedLabel === mobileLabel &&
                      styles.iconPop
                  )}
                  // A new element on selection, so the pop replays
                  key={isItemActive ? "active" : "idle"}
                  name={isItemActive ? mobileActiveIcon : mobileIcon}
                  size="medium"
                />
              </span>
              <RText
                color={isItemActive ? "neutral-black" : "neutral-500"}
                size="body-xs"
              >
                {mobileLabel}
              </RText>
            </NavLink>
          );
        })}
      </div>
    </nav>
  );
}
