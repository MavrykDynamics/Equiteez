/** A Gas Credits top-up in Transaction History. It has no details to open. */
import { BigNumber } from "bignumber.js";
import clsx from "clsx";

import type { GasCreditTopUpItemType } from "~/lib/apis/rwa/orders/orders.types";
import Money from "~/lib/atoms/Money";
import { RText } from "~/lib/atoms/RTypography/RText";
import { formatOrderDate } from "~/routes/trade.$address/components/AssetTabs/OpenOrdersTab/OrderItem";
import { ROrderStatusBadge } from "~/routes/trade.$address/components/AssetTabs/OrderHistoryTab/ROrderStatusBadge";

import { OperationHash } from "./OperationHash";
import styles from "./styles.module.css";

/** The recorded amount, else its units at the decimals recorded with it */
function getTokenAmount({
  amount,
  gas_credit_top_up: topUp,
}: GasCreditTopUpItemType) {
  if (amount !== null) return amount;
  if (topUp.token_decimals == null) return null;

  return new BigNumber(topUp.amount_units)
    .shiftedBy(-topUp.token_decimals)
    .toNumber();
}

export function GasCreditTopUpTableRow({
  transaction,
}: {
  transaction: GasCreditTopUpItemType;
}) {
  const [formattedDate, formattedTime = ""] = formatOrderDate(
    transaction.datetime
  ).split(", ");
  const tokenAmount = getTokenAmount(transaction);
  const isPending = transaction.status.trim().toLowerCase() === "pending";

  return (
    <div className={clsx(styles.row, styles.staticRow)} role="row">
      <div className={styles.cell} role="cell">
        <div className={styles.date}>
          <RText size="body-sm">{formattedDate}</RText>
          <RText color="neutral-700" size="body-s">
            {formattedTime}
          </RText>
        </div>
      </div>
      <div className={styles.cell} role="cell">
        <RText size="body-sm">Gas Credits</RText>
      </div>
      <div className={styles.cell} role="cell">
        <span className={styles.buy}>
          +
          <RText className={styles.typeLabel} size="body-sm">
            Top Up
          </RText>
        </span>
      </div>
      <div className={styles.cell} role="cell">
        <RText size="body-sm" weight="medium">
          {tokenAmount === null ? (
            "—"
          ) : (
            <>
              <Money tooltip={false}>{tokenAmount}</Money>{" "}
              {transaction.gas_credit_top_up.token_symbol}
            </>
          )}
        </RText>
      </div>
      <div className={styles.cell} role="cell">
        <RText size="body-sm">Gas Station</RText>
      </div>
      <div className={styles.cell} role="cell">
        {transaction.operation_hash ? (
          <OperationHash operationHash={transaction.operation_hash} />
        ) : (
          "—"
        )}
      </div>
      <div className={styles.cell} role="cell">
        <ROrderStatusBadge
          label={isPending ? "PENDING" : undefined}
          status={transaction.status}
        />
      </div>
    </div>
  );
}
