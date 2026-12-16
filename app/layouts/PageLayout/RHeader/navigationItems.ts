import { generatePath } from "@remix-run/react";

import { ROUTES } from "~/consts";
import type { RIconName } from "~/lib/atoms/RIcon";

const TRADE_PATH_PREFIX = ROUTES.trade.split("/:")[0];

export type RHeaderNavigationItem = {
  desktopLabel: string;
  mobileLabel: string;
  mobileIcon: RIconName;
  /** The selected tab's icon (Figma "TabBar": filled) */
  mobileActiveIcon: RIconName;
  to: string;
  activePathPrefix?: string;
};

export function getRHeaderNavigationItems(
  tradeAddress?: string
): RHeaderNavigationItem[] {
  return [
    {
      desktopLabel: "Discover",
      mobileLabel: "Discover",
      mobileIcon: "nav-discovery",
      mobileActiveIcon: "nav-discovery-filled",
      to: ROUTES.home,
    },
    {
      desktopLabel: "Trade",
      mobileLabel: "Trade",
      mobileIcon: "nav-trade",
      mobileActiveIcon: "nav-trade-filled",
      to: generatePath(ROUTES.trade, { address: tradeAddress ?? "" }),
      activePathPrefix: TRADE_PATH_PREFIX,
    },
    {
      desktopLabel: "Portfolio",
      mobileLabel: "Portfolio",
      mobileIcon: "nav-portfolio",
      mobileActiveIcon: "nav-portfolio-filled",
      to: ROUTES.portfolio,
    },
  ];
}

/**
 * As NavLink matches: "/" only on itself, other links on their path and the
 * pages under it. For a path the app is not on yet, e.g. the one a tap is
 * navigating to.
 */
export function isRHeaderNavigationItemActiveAt(
  item: RHeaderNavigationItem,
  pathname: string
): boolean {
  const matchesLink =
    item.to === "/"
      ? pathname === "/"
      : pathname === item.to || pathname.startsWith(`${item.to}/`);

  return isRHeaderNavigationItemActive(item, pathname, matchesLink);
}

export function isRHeaderNavigationItemActive(
  item: RHeaderNavigationItem,
  pathname: string,
  isActive: boolean
): boolean {
  if (isActive) {
    return true;
  }

  if (!item.activePathPrefix) {
    return false;
  }

  return (
    pathname === item.activePathPrefix ||
    pathname.startsWith(`${item.activePathPrefix}/`)
  );
}
