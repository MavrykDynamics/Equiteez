import clsx from "clsx";
import type { ReactNode } from "react";
import type { TransactionHistoryItemType } from "~/lib/apis/rwa/orders/orders.types";
import Money from "~/lib/atoms/Money";
import { RButton } from "~/lib/atoms/RButton";
import { RIcon } from "~/lib/atoms/RIcon";
import { RHeading } from "~/lib/atoms/RTypography/RHeading";
import { RText } from "~/lib/atoms/RTypography/RText";
import CustomPopup from "~/lib/organisms/CustomPopup/CustomPopup";
import { formatOrderDate } from "~/routes/trade.$address/components/AssetTabs/OpenOrdersTab/OrderItem";
import { ROrderStatusBadge } from "~/routes/trade.$address/components/AssetTabs/OrderHistoryTab/ROrderStatusBadge";

import { OperationHash } from "./OperationHash";
import styles from "./TransactionDetailsModal.module.css";
import { getTransactionSide } from "./transactionView";
import { toTokenSlug } from "~/lib/assets";
import { AssetIcon } from "~/templates/AssetIcon";
import { useAssetMetadata } from "~/lib/metadata";

type TransactionDetailsModalProps = {
  isOpen: boolean;
  onClose: () => void;
  transaction: TransactionHistoryItemType;
};

export function TransactionDetailsModal({
  isOpen,
  onClose,
  transaction,
}: TransactionDetailsModalProps) {
  const { side, isBuy: isBuyOrder } = getTransactionSide(transaction);
  const assetSlug = toTokenSlug(transaction.token_address);
  const metadata = useAssetMetadata(assetSlug);

  const assetSymbol = metadata.symbol;

  return (
    <CustomPopup
      className={styles.modal}
      contentLabel="Transaction details"
      contentPosition="center"
      isOpen={isOpen}
      onRequestClose={onClose}
      overlayClassName={styles.overlay}
      // Phones: slides up from the bottom (CustomPopup/animations.css)
      portalClassName="sheetOnPhone"
    >
      <div className={styles.closeRow}>
        <button
          aria-label="Close transaction details"
          className={styles.closeButton}
          onClick={onClose}
          type="button"
        >
          <RIcon name="close" size="medium" />
        </button>
      </div>

      <div className={styles.content}>
        <RHeading className={styles.title} size="h6" weight="medium">
          Transaction Details
        </RHeading>

        <dl className={styles.details}>
          <Detail label="Status">
            <ROrderStatusBadge status={transaction.status} />
          </Detail>
          <Detail label="Date">{formatOrderDate(transaction.datetime)}</Detail>
          <Detail label="Source">Spot Wallet</Detail>
          <Detail label="Action">
            <span className={isBuyOrder ? styles.buy : styles.sell}>
              {isBuyOrder ? "+" : "-"}
              {side}
            </span>
          </Detail>
          <Detail label="Assets">
            <span className={styles.assetValue}>
              <AssetIcon
                size={30}
                assetSlug={assetSlug}
                className={styles.assetIcon}
              />
              {assetSymbol}
            </span>
          </Detail>
          <Detail label="Amount">
            {transaction.total === null ? (
              "—"
            ) : (
              <>
                $
                <Money fiat tooltip={false}>
                  {transaction.total}
                </Money>
              </>
            )}
          </Detail>
          <Detail label="Network Commission">—</Detail>
          {/* Phones (Figma 8650:85387): the label above the whole hash,
              wrapped, instead of the shortened one beside it */}
          <Detail isStacked label="TxID">
            {transaction.operation_hash ? (
              <>
                <OperationHash
                  className={styles.hashShort}
                  operationHash={transaction.operation_hash}
                />
                <OperationHash
                  className={styles.hashFull}
                  display="wrap"
                  operationHash={transaction.operation_hash}
                />
              </>
            ) : (
              "—"
            )}
          </Detail>
        </dl>

        <RButton
          className={styles.confirmButton}
          onClick={onClose}
          size="medium"
          tone="black"
        >
          OK
        </RButton>
      </div>
    </CustomPopup>
  );
}

type DetailProps = {
  children: ReactNode;
  /** Phones: the label above the value, which takes the full width */
  isStacked?: boolean;
  label: string;
};

function Detail({ children, isStacked = false, label }: DetailProps) {
  return (
    <div className={clsx(styles.detail, isStacked && styles.detailStacked)}>
      <dt>
        <RText color="neutral-700" size="body-sm">
          {label}
        </RText>
      </dt>
      <dd>
        <RText size="body-sm">{children}</RText>
      </dd>
    </div>
  );
}
