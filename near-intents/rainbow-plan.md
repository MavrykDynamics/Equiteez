# RainbowKit for EVM wallets: implementation plan (MAV-4150)

Spec: `near-intents/rainbow.md`. Branch: `MAV-4150/rainbow-kit` (from `MAV-4112/near-intents-with-dynamic-wallet`).
This file is the working brief for the agent implementing it: decisions are settled, follow them.

## Findings (checked in the code and in node_modules)

- **Version pin.** `@rainbow-me/rainbowkit@2.2.11` (latest) imports `gemini` and `porto` from `wagmi/connectors`; our wagmi `2.14.16` (`@wagmi/connectors` 5.7.12) exports only `injected`, `mock`, `coinbaseWallet`, `metaMask`, `safe`, `walletConnect`. Its peer range (`wagmi ^2.9.0`) hides this. **2.2.8 is the last release that only needs what we have.** Pin it exactly (`"@rainbow-me/rainbowkit": "2.2.8"`). Do not upgrade wagmi in this task.
- **SDKs are lazy.** wagmi's `metaMask` and `coinbaseWallet` connectors `import()` `@metamask/sdk` / `@coinbase/wallet-sdk` on use; both packages are already installed as `@wagmi/connectors` deps. RainbowKit wallet icons and locales are lazy chunks too.
- **z-index.** RainbowKit's dialog overlay is `z-index: 2147483646`, portalled to `document.body`. Deposit Funds (`CustomPopup`, react-modal) overlay is `z-[300]`, and react-modal only hides `#root`. So the RainbowKit modal already stacks above Deposit Funds; no override needed. QA it on 375px and desktop.
- **Theme wrapper.** With a `theme` object, `RainbowKitProvider` wraps all its children in `<div data-rk>` + a `<style>`; `EthereumProvider` wraps almost the whole app in `root.tsx`. Use `theme={null}` and render one `<style>` with `[data-rk]{${cssStringFromTheme(theme)}}` (RainbowKit's documented CSS-variables route), so no wrapper div. `cssStringFromTheme` strips only `:;{}</>`, so `var(--r-…)` values are fine. All `[data-rk]` rules in RainbowKit's CSS are class-scoped, so they never touch app markup.
- **initialChain.** RainbowKit passes `chainId` to `connectAsync`; wagmi's injected connector then switches inside `connect` and **throws on a declined switch, failing the whole connection**. Without `initialChain`, RainbowKit keeps the wallet's chain when it is one of ours, else asks for `chains[0]` (Arbitrum Sepolia).
- **Connecting state.** wagmi's global `status: 'connecting'` stays set while a WalletConnect QR connect is pending, even after the user closes RainbowKit's modal. So `isConnecting` must not mirror it; it covers our own switch/disconnect actions only (plus `isReconnecting` as today).
- **`openConnectModal`** is only defined while disconnected. `connect()` is a no-op when a wallet is connected (the only caller shows "Connect Wallet" while disconnected).
- **SSR.** RainbowKit wallets read `window` when created (installed checks, WalletConnect setup). Keep today's pattern: build the wallet connectors only in the browser; on the server `connectors: []`. `ssr: true` already defers reconnect to `WagmiProvider`'s hydrate on mount.
- **Wrangler (found while implementing).** Vite leaves `@rainbow-me/rainbowkit/wallets` external in the server build; Wrangler 3.78 then bundles it for Pages Functions with esbuild 0.17.19, which panics (`lowerOptionalChain`) on `navigator?.userAgent…` in three wallet chunks. That breaks `wrangler pages dev` and `deploy`. Fix: the wallet list lives in `ethereum.wallets.client.ts` (Remix `.client` = empty module on the server), so the server build imports only `@rainbow-me/rainbowkit` (no such pattern). Keep wallet imports out of any non-`.client` module.
- **Local Wrangler is already broken.** `wrangler pages dev` fails at worker start with `TypeError: inherits5 is not a function` on the base branch too; unrelated to this task.
- **Bundle (measured).** Entry + root: 1,304 → 1,397 KiB gzip (+93; RainbowKit core, emitted in a chunk Rollup names `en_US-…`). Without changes the PWA precache grew 169 → 251 entries (8.7 → 11.5 MiB) from RainbowKit's 75 lazy locale/icon chunks; those now get a `rainbowkit-` prefix (`chunkFileNames` in `vite.config.ts`) and are in `globIgnores`: 176 entries (10.0 MiB). The rest is the MetaMask and Coinbase SDKs, which wagmi's reconnect loads on every page anyway (it calls `getProvider()` on every connector).
- **Consumers.** `walletSelection` is read only by `REthereumWalletDropdown` and `RDepositFundsModal` (reset). `REthereumWalletDropdown` renders only in `IntentsWalletsStep` while disconnected. `ethereumWallet.switchNetwork` has no consumers outside the provider; deposit flows switch via wagmi `useSwitchChain` in `useIntentsDeposit`.
- **The ico dapp** uses plain `getDefaultConfig` + `RainbowKitProvider` with no theming; nothing to share code-wise.

## Decisions (agreed with the user)

1. **No `initialChain`.** Connect on the wallet's current chain when supported, else Arbitrum Sepolia (first chain). Existing "Switch to X" + bridge pre-confirm switch handle the rest.
2. **No `useChainModal`.** Keep the targeted switch buttons, `switchNetwork` and the current error messages. Note the spec deviation in the PR.
3. **Remove `REthereumWalletDropdown`.** "Send from" uses an `RButton` "Connect Wallet" (medium, black, `isLoading` while busy) that calls `ethereumWallet.connect()`. Delete the component folder, the `connectDropdown`/`connectTrigger` styles in `IntentsView.module.css`, and its REGISTRY entry. "Disconnect" on the connected card is the disconnect path.
4. **Context API:** drop `walletSelection`; add `resetError(): void` (clears the error, ends the pending state, ignores late results). `RDepositFundsModal` calls it on reset. Document as a breaking type change in the PR.
5. **Theme:** `modalSize="compact"`, accent `--r-color-neutral-black`, foreground white, `--r-*` greys/radii, `fonts.body = var(--r-font-body)`, titles (`[data-rk] h1`) in `var(--r-font-heading)`. `locale="en-US"`, `appInfo.appName = "Equiteez"`, no disclaimer (no terms route).
6. **Wallets:** `Recommended`: metaMask, rabby, coinbase, walletConnect. `Other`: rainbow, trust, injected ("Browser Wallet"). EIP-6963 wallets show under "Installed" automatically (`multiInjectedProviderDiscovery` default).

## Steps

1. [x] `npm install --save-exact @rainbow-me/rainbowkit@2.2.8`.
2. [x] `ethereum.wallets.client.ts`: `createEthereumWalletConnectors({ appName, projectId })` with `connectorsForWallets`; `ethereum.config.ts` calls it only in the browser, metadata `appName: "Equiteez"`, `appDescription`, `appUrl: window.location.origin`, `appIcon: ${origin}/logo-180.png`, `projectId: WALLETCONNECT_PROJECT_ID`. Keep chains, transports, `ssr: true`, `createStorage({ key: "equiteez.ethereum" })`.
3. [x] `ethereum.theme.ts`: `ETHEREUM_WALLET_THEME = lightTheme({...})` with `--r-*` overrides, plus `ETHEREUM_WALLET_THEME_CSS` (`[data-rk]{…}` + heading font rule).
4. [x] `ethereum.provider.tsx`: `<WagmiProvider><RainbowKitProvider theme={null} modalSize="compact" locale="en-US" appInfo={{ appName }}>` + `<style>` + state provider. Value: drop `walletSelection`, add `resetError`.
5. [x] `useEthereumWalletActions.ts`: `connect` → `openConnectModal?.()`; actions = `switchNetwork | disconnect` behind the same pending guard and `actionIdRef`; `resetError` replaces `handleClose`. Remove `useConnect`, picker state.
6. [x] `ethereumErrors.ts`: drop the `connect` branch and `ProviderNotFoundError` (RainbowKit shows its own connect errors).
7. [x] `ethereum.provider.types.ts`: remove `walletSelection` (and the `Connector` import), add `resetError`.
8. [x] `IntentsWalletsStep.tsx` → `RButton`; remove `REthereumWalletDropdown` folder + CSS overrides; `RDepositFundsModal.tsx` → `resetError`.
9. [x] `root.tsx` `links`: `@rainbow-me/rainbowkit/styles.css?url`.
10. [x] Tests: `useEthereumWalletActions.test.ts` (mock `@rainbow-me/rainbowkit`; connect opens modal; reset ignores late errors; guard), `RDepositFundsModal.test.tsx` (`resetError`), `IntentsView.test.tsx` (no dropdown mock; Connect button), new `ethereum.config.test.ts` (server build has no connectors, keeps chains/storage key). `useIntentsDeposit` tests only need to typecheck.
11. [x] Docs: `docs/intents-deposits.md` (Step 1 row), REGISTRY (remove entry), `.claude/CLAUDE.md` EthereumProvider line.
12. [x] Build: measured (see Findings); RainbowKit lazy chunks out of the precache.
13. [x] Checks. Build passes; SSR smoke test on the dev server (200, theme `<style>` and RainbowKit stylesheet in the HTML). Lint, typecheck and tests are clean for every changed file; the repo-wide runs still fail only on what the base branch already fails on: lint in untouched files and `dev-dist/`, typecheck in 7 untouched files, 4 tests in `intentsFunding.contract.test.ts` ("Deposit not found.").
14. [ ] Manual QA below, in a browser with real wallets (hydration warnings included).
15. [ ] Follow-up (not in this task): wagmi's reconnect loads every connector's SDK on page load; consider `reconnect` with only the recent connector if load time matters.

## Manual QA (needs real wallets; report as not done if not run)

- Connect from Deposit Funds → Any Network: modal themed, above the Deposit modal, 375px + desktop; Escape/backdrop closes only RainbowKit.
- MetaMask, Rabby, Coinbase Wallet, WalletConnect QR (desktop) and deep link (mobile); EIP-6963 wallets under "Installed".
- Reload keeps the session (`equiteez.ethereum`), including a session made before this change (injected `io.metamask`, WalletConnect).
- Disconnect clears it; wrong-network "Switch to X" works with the current messages.
- Arbitrum Sepolia USDT → WrapBridge and a 1Click EVM deposit end to end.
- WalletConnect project ID (`WALLETCONNECT_PROJECT_ID`, default `a41a5ab5…`) allowlists production/preview domains in WalletConnect Cloud: the user must confirm.

## PR notes

- `EthereumContext`: `walletSelection` removed, `resetError` added. `isConnecting` now means "a switch/disconnect is running" (connect progress lives in RainbowKit's modal).
- Spec deviations: no `useChainModal`, no `initialChain` (reasons above); `REthereumWalletDropdown` removed, so disconnect is the card's button.
- RainbowKit pinned to 2.2.8 because of wagmi 2.14 (see Findings).
