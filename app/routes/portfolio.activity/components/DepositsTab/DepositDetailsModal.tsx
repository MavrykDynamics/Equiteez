import clsx from "clsx";
import { useId, useState, type ReactNode } from "react";

import type { TransferHistoryItemType } from "~/lib/apis/rwa/orders/orders.types";
import { toTokenSlug } from "~/lib/assets";
import Money from "~/lib/atoms/Money";
import { RButton } from "~/lib/atoms/RButton";
import { RIcon } from "~/lib/atoms/RIcon";
import { RHeading } from "~/lib/atoms/RTypography/RHeading";
import { RText } from "~/lib/atoms/RTypography/RText";
import { useAssetMetadata } from "~/lib/metadata";
import CustomPopup from "~/lib/organisms/CustomPopup/CustomPopup";
import { CopyableAddress } from "~/routes/_index/components/DepositFunds/components/DepositParts";
import { OperationHash } from "~/routes/portfolio.activity/components/TransactionHistoryTab/OperationHash";
import { formatOrderDate } from "~/routes/trade.$address/components/AssetTabs/OpenOrdersTab/OrderItem";
import { AssetIcon } from "~/templates/AssetIcon";

import { RTransferTypeIcon } from "./RTransferTypeIcon";
import styles from "./DepositDetailsModal.module.css";
import { formatTransferChains, getTypeLabel } from "./depositTypeLabel";

type DepositDetailsModalProps = {
  deposit: TransferHistoryItemType;
  isOpen: boolean;
  onClose: () => void;
};

/** Figma "Transaction Details" 9792:5790, 9792:5870 (technical details). */
export function DepositDetailsModal({
  deposit,
  isOpen,
  onClose,
}: DepositDetailsModalProps) {
  const assetSlug = toTokenSlug(deposit.token_address);
  const metadata = useAssetMetadata(assetSlug);
  const isDeposit = deposit.type === "deposit";
  const [isTechnicalOpen, setIsTechnicalOpen] = useState(false);
  const technicalId = useId();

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
            <span className={styles.statusBadge}>
              <RText className={styles.statusText} size="body-s">
                {deposit.status || "CONFIRMED"}
              </RText>
            </span>
          </Detail>
          <Detail label="Date">
            {formatOrderDate(deposit.datetime) || "-"}
          </Detail>
          <Detail label="Type">
            <span
              className={isDeposit ? styles.depositType : styles.withdrawalType}
            >
              <RTransferTypeIcon
                aria-hidden="true"
                className={styles.typeIcon}
                type={deposit.type}
              />
              {getTypeLabel(deposit)}
            </span>
          </Detail>
          <Detail label={isDeposit ? "You received" : "You sent"}>
            <span className={styles.assetValue}>
              <span>
                <Money tooltip={false}>{deposit.amount}</Money>{" "}
                {metadata?.symbol}
              </span>
              <AssetIcon
                assetSlug={assetSlug}
                className={styles.assetIcon}
                size={20}
              />
            </span>
          </Detail>
          {deposit.total !== null && (
            <Detail label="Value">
              $
              <Money fiat tooltip={false}>
                {deposit.total}
              </Money>
            </Detail>
          )}
          {deposit.from && (
            <Detail isStacked label="From">
              <CopyableAddress address={deposit.from} label="sender address" />
            </Detail>
          )}
          {deposit.to && (
            <Detail isStacked label="To">
              <CopyableAddress address={deposit.to} label="recipient address" />
            </Detail>
          )}
        </dl>
        <div className={styles.technical}>
          <button
            aria-controls={technicalId}
            aria-expanded={isTechnicalOpen}
            className={styles.technicalToggle}
            onClick={() => setIsTechnicalOpen((isShown) => !isShown)}
            type="button"
          >
            <RText size="body-sm" weight="medium">
              Technical Details
            </RText>
            <RIcon
              name={isTechnicalOpen ? "arrow-short-up" : "arrow-short-down"}
              size="small"
            />
          </button>
          <dl
            className={styles.details}
            hidden={!isTechnicalOpen}
            id={technicalId}
          >
            <Detail label="Networks">{formatTransferChains(deposit)}</Detail>
            {/* Phones (Figma 8650:85387): the label above the whole hash,
                wrapped, instead of the shortened one beside it */}
            <Detail isStacked label="Transaction ID">
              <OperationHash
                className={styles.hashShort}
                operationHash={deposit.operation_hash}
              />
              <OperationHash
                className={styles.hashFull}
                display="wrap"
                operationHash={deposit.operation_hash}
              />
            </Detail>
          </dl>
        </div>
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
