/** Why a gasless order cannot be placed or failed, with the way out. */
import { Link } from "@remix-run/react";

import { ROUTES } from "~/consts/routes";
import type { RelayFailureNotice } from "~/lib/relay/relayFailure";

import styles from "./GasStationMessage.module.css";

export function GasStationMessage({
  notice,
  onAddCredits,
}: {
  notice: RelayFailureNotice;
  onAddCredits?: () => void;
}) {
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

  if (notice.kind === "credit-shortage") {
    return (
      <>
        {notice.reason}{" "}
        {onAddCredits ? (
          <AddCreditsButton onClick={onAddCredits} />
        ) : (
          "Add Gas Credits"
        )}{" "}
        or {settingsLink("switch to MVRK")}.
      </>
    );
  }

  return (
    <>
      {notice.reason} Try again later or {settingsLink("switch to MVRK")}.
    </>
  );
}

export function LowCreditsMessage({
  onAddCredits,
}: {
  onAddCredits: () => void;
}) {
  return (
    <>
      Running low on Gas Credits. <AddCreditsButton onClick={onAddCredits} /> to
      keep trading.
    </>
  );
}

function AddCreditsButton({ onClick }: { onClick: () => void }) {
  return (
    <button className={styles.link} onClick={onClick} type="button">
      Add Gas Credits
    </button>
  );
}
