import { cssStringFromTheme, lightTheme } from "@rainbow-me/rainbowkit";

const baseTheme = lightTheme({
  accentColor: "var(--r-color-neutral-black)",
  accentColorForeground: "var(--r-color-neutral-white)",
  overlayBlur: "none",
});

/** RainbowKit modal in Equiteez 2.0 tokens (`app/styles/redesign.css`). */
export const ETHEREUM_WALLET_THEME: typeof baseTheme = {
  ...baseTheme,
  colors: {
    ...baseTheme.colors,
    actionButtonSecondaryBackground: "var(--r-color-neutral-50)",
    closeButton: "var(--r-color-neutral-700)",
    closeButtonBackground: "var(--r-color-neutral-50)",
    connectionIndicator: "var(--r-color-green-500)",
    error: "var(--r-color-red-500)",
    generalBorder: "var(--r-color-neutral-100)",
    generalBorderDim: "var(--r-color-neutral-50)",
    menuItemBackground: "var(--r-color-neutral-50)",
    modalBackground: "var(--r-color-neutral-white)",
    modalText: "var(--r-text-body-black)",
    modalTextDim: "var(--r-color-neutral-400)",
    modalTextSecondary: "var(--r-color-neutral-600)",
    selectedOptionBorder: "var(--r-color-neutral-200)",
  },
  fonts: { body: "var(--r-font-body)" },
  radii: {
    actionButton: "var(--r-radius-pill)",
    connectButton: "var(--r-radius-12)",
    menuButton: "var(--r-radius-12)",
    modal: "var(--r-radius-lg)",
    modalMobile: "var(--r-radius-lg)",
  },
  shadows: { ...baseTheme.shadows, dialog: "var(--r-shadow-visual)" },
};

/**
 * Theme variables for every `[data-rk]` root: the modal portal included.
 * Rendered by `EthereumProvider` with `theme={null}`, so RainbowKit does not
 * wrap the app in its own theme element. RainbowKit has one font setting;
 * titles (`h1`, styled by a class) use the heading font.
 */
export const ETHEREUM_WALLET_THEME_CSS = [
  `[data-rk]{${cssStringFromTheme(ETHEREUM_WALLET_THEME)}}`,
  "[data-rk] h1[class]{font-family:var(--r-font-heading);font-weight:var(--r-font-weight-medium)}",
].join("");
