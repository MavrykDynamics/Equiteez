/** Why a gasless order cannot be placed or failed, with the way out. */
import type { RelayFailureNotice } from "~/lib/relay/relayFailure";

import styles from "./GasStationMessage.module.css";

export function GasStationMessage({
  notice,
  onAddCredits,
}: {
  notice: RelayFailureNotice;
  onAddCredits?: () => void;
}) {
  if (notice.kind === "credit-shortage" && onAddCredits) {
    return (
      <>
        {notice.reason} <AddCreditsButton onClick={onAddCredits} /> to keep
        trading.
      </>
    );
  }

  return <>{notice.message}</>;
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
