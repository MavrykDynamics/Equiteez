import { useId, useState } from "react";

import {
  INTENTS_CUSTOM_SLIPPAGE_MAX_BPS,
  INTENTS_DEFAULT_SLIPPAGE_BPS,
  INTENTS_SLIPPAGE_OPTIONS_BPS,
} from "~/consts/intents";
import { RIcon } from "~/lib/atoms/RIcon";
import { formatBps } from "~/lib/intents/intentCatalog";

import styles from "./IntentsView.module.css";

const isPreset = (bps: number) =>
  (INTENTS_SLIPPAGE_OPTIONS_BPS as readonly number[]).includes(bps);

/** "0.5" → 50 bps; null unless 0.01–50% with at most two decimals. */
export function parseCustomSlippage(text: string): number | null {
  const value = text.trim().replace(",", ".");
  if (!/^\d{1,2}(\.\d{1,2})?$/.test(value)) return null;
  const bps = Math.round(Number(value) * 100);
  return bps > 0 && bps <= INTENTS_CUSTOM_SLIPPAGE_MAX_BPS ? bps : null;
}

type IntentsSlippageToggleProps = {
  slippageBps: number;
  isOpen: boolean;
  disabled?: boolean;
  panelId: string;
  onToggle: () => void;
};

/** "Auto (1%)" for the default, else the chosen percentage. */
export const getSlippageLabel = (bps: number) =>
  bps === INTENTS_DEFAULT_SLIPPAGE_BPS
    ? `Auto (${formatBps(bps)})`
    : formatBps(bps);

/** The select of the Price protection row; opens the panel under it. */
export function IntentsSlippageToggle({
  slippageBps,
  isOpen,
  disabled = false,
  panelId,
  onToggle,
}: IntentsSlippageToggleProps) {
  return (
    <button
      aria-controls={panelId}
      aria-expanded={isOpen}
      aria-label={`Price protection: ${getSlippageLabel(slippageBps)}`}
      className={styles.slippageToggle}
      data-open={isOpen || undefined}
      disabled={disabled}
      onClick={onToggle}
      type="button"
    >
      {getSlippageLabel(slippageBps)}
      <RIcon name="arrow-short-down" size="small" />
    </button>
  );
}

type IntentsSlippagePanelProps = {
  id: string;
  slippageBps: number;
  disabled?: boolean;
  onChange: (bps: number) => void;
};

/** Presets (0.10–3%) and a custom percentage, as in the design. */
export function IntentsSlippagePanel({
  id,
  slippageBps,
  disabled = false,
  onChange,
}: IntentsSlippagePanelProps) {
  const inputId = useId();
  const [custom, setCustom] = useState(() =>
    isPreset(slippageBps) ? "" : String(slippageBps / 100)
  );
  const isCustomInvalid = custom.trim() !== "" && !parseCustomSlippage(custom);

  const handleCustomChange = (text: string) => {
    setCustom(text);
    const bps = parseCustomSlippage(text);
    if (bps) onChange(bps);
  };

  return (
    <div className={styles.slippagePanel} id={id}>
      <p className={styles.slippageText}>
        The most the rate may move against you. If it moves more, your deposit
        is cancelled or refunded.
      </p>
      <div
        aria-label="Price protection"
        className={styles.slippageOptions}
        role="radiogroup"
      >
        {INTENTS_SLIPPAGE_OPTIONS_BPS.map((bps) => (
          <button
            aria-checked={slippageBps === bps && !custom}
            className={styles.slippageOption}
            data-active={(slippageBps === bps && !custom) || undefined}
            disabled={disabled}
            key={bps}
            onClick={() => {
              setCustom("");
              onChange(bps);
            }}
            role="radio"
            type="button"
          >
            {formatBps(bps)}
          </button>
        ))}
        <label
          className={styles.slippageCustom}
          data-active={(custom && !isCustomInvalid) || undefined}
          data-invalid={isCustomInvalid || undefined}
          htmlFor={inputId}
        >
          <input
            aria-invalid={isCustomInvalid || undefined}
            aria-label="Custom price protection, percent"
            disabled={disabled}
            id={inputId}
            inputMode="decimal"
            onChange={(event) => handleCustomChange(event.target.value)}
            placeholder="Custom"
            value={custom}
          />
          <span aria-hidden="true">%</span>
        </label>
      </div>
      {isCustomInvalid && (
        <span className={styles.error} role="alert">
          Enter a value from 0.01% to {INTENTS_CUSTOM_SLIPPAGE_MAX_BPS / 100}
          %.
        </span>
      )}
    </div>
  );
}
