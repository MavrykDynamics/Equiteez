/**
 * The Add Gas Credit modal with the live tariff, the wallet's balance of the
 * fee token and the top-up itself. Render it outside a dropdown: clicks in the
 * modal count as outside clicks there.
 */
import { useEffect, useState } from "react";

import { getTopUpBlockedReason } from "~/lib/credits/credits.utils";
import { useAddCredits } from "~/lib/credits/useAddCredits";
import {
  useCreditTokenWalletBalance,
  useCredits,
} from "~/lib/credits/useCredits";

import { AddCreditsModal } from "./AddCreditsModal";

export function AddGasCredits({
  isOpen,
  onClose,
}: {
  isOpen: boolean;
  onClose: () => void;
}) {
  // Read from the first opening on: while closing, the content must not change
  const [isUsed, setIsUsed] = useState(isOpen);
  const { config } = useCredits(isOpen || isUsed);
  const walletBalance = useCreditTokenWalletBalance(config);
  const addCredits = useAddCredits();

  useEffect(() => {
    if (isOpen) setIsUsed(true);
  }, [isOpen]);

  return (
    <AddCreditsModal
      blockedReason={getTopUpBlockedReason(config)}
      fee={config?.state === "ready" ? config.config.fee : undefined}
      isOpen={isOpen}
      onAddCredits={addCredits}
      onClose={onClose}
      walletBalance={walletBalance}
    />
  );
}
