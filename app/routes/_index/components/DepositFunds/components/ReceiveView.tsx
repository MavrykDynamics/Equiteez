import MavrykTokenIcon from "~/icons/mvrkToken.svg";
import { RTokenIcon } from "~/lib/atoms/RTokenIcon";
import { INTENT_BRIDGE_DESTINATION } from "~/lib/intents/intentBridge";
import { RAlert } from "~/templates/Alert/RAlert";

import { DepositAddressCard } from "./DepositAddressCard";
import {
  DetailRow,
  MavrykTokenNetworkIcon,
  ValueWithIcon,
} from "./DepositParts";
import styles from "./ReceiveView.module.css";

type ReceiveViewProps = {
  mavrykAddress: string;
  /** Replaces the default note about what to send */
  description?: string;
  /** false outside the deposit modal's tabs */
  isTabPanel?: boolean;
};

/** Block time and confirmations of a plain Mavryk transfer. */
const EXPECTED_ARRIVAL = "~15 sec";

/** "From Mavryk": the Equiteez address to send Mavryk tokens to. */
export function ReceiveView({
  mavrykAddress,
  description,
  isTabPanel = true,
}: ReceiveViewProps) {
  const { symbol } = INTENT_BRIDGE_DESTINATION;
  return (
    <div className={styles.panel} role={isTabPanel ? "tabpanel" : undefined}>
      <DepositAddressCard
        address={mavrykAddress}
        copyLabel="Mavryk deposit address"
        label="Your Equiteez wallet address on Mavryk"
        logo={<RTokenIcon label="Mavryk" src={MavrykTokenIcon} />}
        qrLabel="QR code for the Mavryk deposit address"
      />
      <dl aria-label="What to send" className={styles.rows}>
        <DetailRow label="Token">
          <ValueWithIcon
            icon={<MavrykTokenNetworkIcon size="small" symbol={symbol} />}
          >
            {symbol} on Mavryk
          </ValueWithIcon>
        </DetailRow>
        <DetailRow label="Expected arrival">{EXPECTED_ARRIVAL}</DetailRow>
      </dl>
      <RAlert type="info" variant="message">
        {description ??
          `Only send ${symbol} on Mavryk to this address. It lands in your Equiteez wallet as it is, with no fees.`}
      </RAlert>
    </div>
  );
}
