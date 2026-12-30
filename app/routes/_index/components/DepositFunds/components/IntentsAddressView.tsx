import { useState, type ReactNode } from "react";

import { RTokenIcon } from "~/lib/atoms/RTokenIcon";
import { RPopupHeader } from "~/lib/molecules/RPopupHeader";
import type { IntentFundingInstructions } from "~/lib/apis/intents";
import { getIntentTokenIcon } from "~/lib/intents/intentAssetIcon";
import { fromRawAmount } from "~/lib/intents/intentCatalog";
import { toDisplayAddress } from "~/lib/intents/intentNetworks";
import { formatCountdown, secondsUntil } from "~/lib/intents/intentQuote";
import { RAlert } from "~/templates/Alert/RAlert";

import { DepositAddressCard, DepositAddressExtra } from "./DepositAddressCard";
import {
  formatArrivalEstimate,
  formatDepositRate,
  formatEstimatedAmount,
  formatRawDepositAmount,
  getHowItWorks,
} from "./depositFormat";
import {
  ArrivalRow,
  CopyableAddress,
  DetailRow,
  MavrykTokenNetworkIcon,
  PoweredBy,
  SourceTokenIcon,
  ValueWithIcon,
} from "./DepositParts";
import { CollapsibleDetails } from "./DepositReview";
import styles from "./IntentsAddressView.module.css";
import {
  IntentsCoinNetworkFields,
  type IntentsSourcePick,
} from "./IntentsCoinNetworkFields";
import { useMenuSpace } from "./useMenuSpace";
import type { QuoteReview } from "./useReviewRepricing";

type IntentsAddressViewProps = {
  review: QuoteReview;
  /** Published for this operation and checked against the request. */
  instructions: IntentFundingInstructions;
  operationId?: string;
  now: number;
  /**
   * Coin and network, to pick others. The address belongs to one deposit, so
   * another pick leaves this screen for a new one.
   */
  sourcePick?: IntentsSourcePick;
  alerts?: ReactNode;
  /** Send actions, e.g. "I've sent the deposit". */
  fundingSlot?: ReactNode;
  onBack: () => void;
  onClose: () => void;
};

/**
 * Deposit address of one operation, to pay from any wallet or exchange: the
 * coin and network, the address with its QR code, the memo when one is
 * needed, the exact amount and the time left to send.
 */
export function IntentsAddressView({
  review,
  instructions,
  operationId,
  now,
  sourcePick,
  alerts,
  fundingSlot,
  onBack,
  onClose,
}: IntentsAddressViewProps) {
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const { formRef, contentRef, formStyle } = useMenuSpace(openMenu);
  const { option, settlement, request, preview } = review;
  const { asset, network } = option;
  const { destination } = settlement;
  const amount = fromRawAmount(instructions.amount, asset.decimals);
  const amountText = `${formatRawDepositAmount(instructions.amount, asset.decimals)} ${asset.symbol}`;
  const expected = fromRawAmount(
    instructions.bridgeableAmountOut,
    settlement.decimals
  );
  const minimum = fromRawAmount(
    instructions.bridgeableMinAmountOut,
    settlement.decimals
  );
  const timeEstimate = formatArrivalEstimate(
    preview.providerTimeEstimateSeconds
  );

  return (
    <div className={styles.screen}>
      <RPopupHeader
        onBack={onBack}
        onClose={onClose}
        title="Send From External Wallet"
      />

      <div className={styles.body} ref={formRef} style={formStyle}>
        {sourcePick && (
          <IntentsCoinNetworkFields
            {...sourcePick}
            coin={asset.symbol}
            menuContentRef={contentRef}
            onOpenMenuChange={setOpenMenu}
            openMenu={openMenu}
            selected={option}
          />
        )}
        <DepositAddressCard
          address={instructions.depositAddress}
          copyLabel="deposit address"
          label={`Your ${asset.symbol} deposit address on ${network.name}`}
          logo={
            <RTokenIcon
              label={asset.symbol}
              src={getIntentTokenIcon(asset.symbol, asset.coingeckoId)}
            />
          }
          qrLabel={`QR code for the ${network.name} deposit address`}
        >
          {instructions.depositMemo && (
            <DepositAddressExtra label="Memo (required)">
              <CopyableAddress address={instructions.depositMemo} label="memo">
                {instructions.depositMemo}
              </CopyableAddress>
            </DepositAddressExtra>
          )}
        </DepositAddressCard>

        <div className={styles.details}>
          <dl aria-label="Deposit instructions" className={styles.rows}>
            <DetailRow label="Send exactly">
              <ValueWithIcon
                icon={<SourceTokenIcon option={option} size="small" />}
              >
                <CopyableAddress
                  address={amount.toFixed()}
                  label="exact amount"
                >
                  {amountText}
                </CopyableAddress>
              </ValueWithIcon>
            </DetailRow>
            <DetailRow label="Send within">
              <span aria-live="off" className={styles.timer} role="timer">
                {formatCountdown(
                  secondsUntil(instructions.fundingExpiresAt, now)
                )}
              </span>
            </DetailRow>
            <DetailRow label="Rate">
              {`1 ${asset.symbol} ≈ ${formatDepositRate(expected.div(amount))} ${destination.symbol}`}
            </DetailRow>
            <DetailRow label="You get">
              <ValueWithIcon
                icon={
                  <MavrykTokenNetworkIcon
                    size="small"
                    symbol={destination.symbol}
                  />
                }
              >
                {`≈ ${formatEstimatedAmount(expected)} ${destination.symbol}`}
              </ValueWithIcon>
            </DetailRow>
          </dl>
          <CollapsibleDetails>
            <DetailRow label="You get at least">
              {`${formatEstimatedAmount(minimum)} ${destination.symbol}`}
            </DetailRow>
            <DetailRow label="Refunds go to">
              <CopyableAddress
                address={toDisplayAddress(request.refundAddress)}
                label="refund address"
              />
            </DetailRow>
            {operationId && (
              <DetailRow label="Operation ID">
                <CopyableAddress address={operationId} label="operation ID" />
              </DetailRow>
            )}
          </CollapsibleDetails>
          <hr className={styles.divider} />
          <ArrivalRow
            arrival={`Arrives in ${timeEstimate ?? "seconds to minutes"}`}
            explanation={getHowItWorks({
              isBridge: false,
              sent: amountText,
              networkName: network.name,
              settlementSymbol: settlement.symbol,
              destinationSymbol: destination.symbol,
            })}
          />
        </div>

        <RAlert variant="message">
          Only send {asset.symbol} on {network.name} to this address. Funds sent
          on another network can&apos;t be recovered.
          <br />
          Send exactly {amountText} in one transfer. If an exchange takes its
          fee from the amount, less arrives and the deposit is refunded.
          {instructions.depositMemo &&
            " Include the memo, or the deposit can't be credited."}
        </RAlert>

        {alerts}
        <div className={styles.actions}>{fundingSlot}</div>
        <PoweredBy />
      </div>
    </div>
  );
}
