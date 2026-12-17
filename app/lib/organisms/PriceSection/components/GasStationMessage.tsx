/** Why a gasless order cannot be placed or failed, with the way out. */
import { Link } from "@remix-run/react";

import { ROUTES } from "~/consts/routes";
import type { RelayFailureNotice } from "~/lib/relay/relayFailure";

import styles from "./GasStationMessage.module.css";

export function GasStationMessage({ notice }: { notice: RelayFailureNotice }) {
  const settingsLink = (label: string) => (
    <Link className={styles.link} to={ROUTES.portfolioWallet}>
      {label}
    </Link>
  );

  if (notice.kind === "payment-mismatch") {
    return (
      <>
        {notice.reason} Review the order and submit it again, or change the{" "}
        {settingsLink("payment method")}.
      </>
    );
  }

  return (
    <>
      {notice.reason}{" "}
      {notice.kind === "credit-shortage" ? "You can" : "Try again later or"}{" "}
      {settingsLink("switch to MVRK")}.
    </>
  );
}
