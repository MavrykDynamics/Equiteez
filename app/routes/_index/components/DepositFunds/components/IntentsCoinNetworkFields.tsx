import {
  useMemo,
  type Dispatch,
  type ReactNode,
  type RefObject,
  type SetStateAction,
} from "react";

import { RTokenIcon } from "~/lib/atoms/RTokenIcon";
import {
  RCustomDropdown,
  RDropdownBodyContent,
  RDropdownFaceContent,
} from "~/lib/organisms/RCustomDropdown/RCustomDropdown";
import {
  getIntentNetworkIcon,
  getIntentTokenIcon,
} from "~/lib/intents/intentAssetIcon";
import type { IntentSourceOption } from "~/lib/intents/intentCatalog";

import { DepositMenuRow } from "./DepositMenuRow";
import { getIntentTokenTitle, groupIntentCoins } from "./intentPickers";
import styles from "./IntentsCoinNetworkFields.module.css";

type IntentsCoinNetworkFieldsProps = {
  options: readonly IntentSourceOption[];
  /** Symbol picked first; null until then. */
  coin: string | null;
  /** Asset picked with the network; undefined until then. */
  selected: IntentSourceOption | undefined;
  disabled?: boolean;
  isLoading?: boolean;
  onCoinChange: (coin: string) => void;
  onNetworkChange: (assetId: string) => void;
  /** The form knows the open menu: it makes room for it (`useMenuSpace`). */
  openMenu: string | null;
  onOpenMenuChange: Dispatch<SetStateAction<string | null>>;
  /** Wrapper of the open menu's content, measured by `useMenuSpace`. */
  menuContentRef: RefObject<HTMLDivElement>;
};

/** The two fields outside the form: the coins offered and what a pick does. */
export type IntentsSourcePick = Pick<
  IntentsCoinNetworkFieldsProps,
  "options" | "disabled" | "onCoinChange" | "onNetworkChange"
>;

type FieldProps = {
  label: string;
  placeholder: string;
  value: { icon: ReactNode; title: string; subtitle?: string } | null;
  disabled: boolean;
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  menuContentRef: RefObject<HTMLDivElement>;
  children: ReactNode;
};

function Field({
  label,
  placeholder,
  value,
  disabled,
  isOpen,
  onOpenChange,
  menuContentRef,
  children,
}: FieldProps) {
  return (
    <div className={styles.field} data-disabled={disabled || undefined}>
      <span className={styles.label}>{label}</span>
      <RCustomDropdown
        className={styles.dropdown}
        disabled={disabled}
        isOpen={isOpen}
        onOpenChange={onOpenChange}
      >
        <RDropdownFaceContent
          aria-label={value ? `${label}: ${value.title}` : placeholder}
          className={styles.trigger}
        >
          <span className={styles.value}>
            {value ? value.icon : <span className={styles.emptyIcon} />}
            {value ? (
              <span className={styles.title}>
                {value.title}
                {value.subtitle && (
                  <span className={styles.subtitle}>{value.subtitle}</span>
                )}
              </span>
            ) : (
              <span className={styles.placeholder}>{placeholder}</span>
            )}
          </span>
        </RDropdownFaceContent>
        <RDropdownBodyContent aria-label={label} className={styles.menu}>
          <div className={styles.list} ref={menuContentRef}>
            {children}
          </div>
        </RDropdownBodyContent>
      </RCustomDropdown>
    </div>
  );
}

/**
 * "Send From External Wallet": the coin first, then the network it is sent
 * on. The network list opens by itself, and a coin with one network needs
 * no second pick.
 */
export function IntentsCoinNetworkFields({
  options,
  coin,
  selected,
  disabled = false,
  isLoading = false,
  onCoinChange,
  onNetworkChange,
  openMenu,
  onOpenMenuChange,
  menuContentRef,
}: IntentsCoinNetworkFieldsProps) {
  const coins = useMemo(() => groupIntentCoins(options), [options]);
  const networks = coins.find(({ symbol }) => symbol === coin)?.options ?? [];

  // Closing one menu never closes the other, which may just have opened.
  const handleOpenChange = (menu: "coin" | "network", isOpen: boolean) =>
    onOpenMenuChange((current) =>
      isOpen ? menu : current === menu ? null : current
    );
  const handleCoin = (symbol: string, coinOptions: IntentSourceOption[]) => {
    onCoinChange(symbol);
    const only = coinOptions.length === 1 ? coinOptions[0] : undefined;
    if (only) onNetworkChange(only.assetId);
    onOpenMenuChange(only ? null : "network");
  };
  const handleNetwork = (assetId: string) => {
    onNetworkChange(assetId);
    onOpenMenuChange(null);
  };

  return (
    <>
      <Field
        disabled={disabled || coins.length === 0}
        isOpen={openMenu === "coin"}
        label="Coin"
        menuContentRef={menuContentRef}
        onOpenChange={(isOpen) => handleOpenChange("coin", isOpen)}
        placeholder={isLoading ? "Loading coins…" : "Select Coin"}
        value={
          coin
            ? {
                icon: (
                  <RTokenIcon
                    label={coin}
                    size="large"
                    src={getIntentTokenIcon(
                      coin,
                      networks[0]?.asset.coingeckoId
                    )}
                  />
                ),
                title: coin,
              }
            : null
        }
      >
        {coins.map(({ symbol, options: coinOptions, networkCount }) => (
          <DepositMenuRow
            icon={
              <RTokenIcon
                label={symbol}
                size="large"
                src={getIntentTokenIcon(
                  symbol,
                  coinOptions[0]?.asset.coingeckoId
                )}
              />
            }
            isSelected={symbol === coin}
            key={symbol}
            note="Available"
            onClick={() => handleCoin(symbol, coinOptions)}
            title={symbol}
            value={`${networkCount} ${networkCount === 1 ? "network" : "networks"}`}
          />
        ))}
      </Field>
      <Field
        disabled={disabled || !coin}
        isOpen={openMenu === "network"}
        label="Network"
        menuContentRef={menuContentRef}
        onOpenChange={(isOpen) => handleOpenChange("network", isOpen)}
        placeholder="Select Network"
        value={
          selected
            ? {
                icon: (
                  <RTokenIcon
                    label={selected.network.name}
                    size="large"
                    src={getIntentNetworkIcon(selected.network.key)}
                  />
                ),
                title: selected.network.key.toUpperCase(),
                subtitle: selected.network.name,
              }
            : null
        }
      >
        {networks.map((option) => {
          // Two assets of one symbol on one network: the contract tells them apart.
          const title = getIntentTokenTitle(option, options);
          return (
            <DepositMenuRow
              icon={
                <RTokenIcon
                  label={option.network.name}
                  size="large"
                  src={getIntentNetworkIcon(option.network.key)}
                />
              }
              isSelected={option.assetId === selected?.assetId}
              key={option.assetId}
              onClick={() => handleNetwork(option.assetId)}
              subtitle={option.network.name}
              title={option.network.key.toUpperCase()}
              value={title === option.asset.symbol ? undefined : title}
            />
          );
        })}
      </Field>
    </>
  );
}
