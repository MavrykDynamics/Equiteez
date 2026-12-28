import { RButton } from "~/lib/atoms/RButton";
import { RAlert } from "~/templates/Alert/RAlert";

import styles from "./IntentsView.module.css";

/** Every deposit lands in the Equiteez wallet, so it comes first. */
export function MavrykWalletNotice({
  isBusy,
  onConnect,
}: {
  isBusy: boolean;
  onConnect: () => Promise<void> | void;
}) {
  return (
    <RAlert type="info" variant="message">
      <span className={styles.notice}>
        Connect your Equiteez wallet first: it receives the deposit.
        <RButton
          isLoading={isBusy}
          onClick={onConnect}
          size="small"
          tone="black"
        >
          Connect Mavryk Wallet
        </RButton>
      </span>
    </RAlert>
  );
}
