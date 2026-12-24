Context

Equiteez connects EVM wallets with wagmi ^2.14 and viem ^2.26 in app/providers/EthereumProvider/:

ethereum.config.ts sets up wagmi with the injected() and walletConnect() connectors. The chains are Arbitrum Sepolia plus the 1Click (INTENTS_EVM_CHAINS) source chains, each with fallback RPC transports. Sessions are stored in localStorage under equiteez.ethereum.

useEthereumWalletActions.ts handles connect, disconnect and network switching and holds the error state. It also controls our own wallet-picker modal through walletSelection in the context.

The context is used by REthereumWalletDropdown, the Deposit Funds modal (IntentsView, IntentsWalletsStep, IntentsDetailsStep, IntentsBridgeReviewView, IntentsBridgeStatusView) and useIntentsDeposit.

Problems with the current setup:

We maintain our own wallet-picker UI.

Wallet support is limited to whatever injected wallet the browser has, plus the WalletConnect QR.

There is no wallet discovery (EIP-6963), no mobile deep links, no recent-wallet list, and network switching is basic.

Goal

Replace our custom EVM wallet-selection flow with RainbowKit, keeping wagmi as the underlying layer. The EthereumContext API must stay the same so that consumers (the USDT bridge and the 1Click deposit flow) need no changes.

Scope

Dependencies

Add @rainbow-me/rainbowkit at a v2 release that works with our wagmi 2, viem 2 and @tanstack/react-query 5.

Check bundle size, and keep it out of the PWA precache if it is heavy.

Config

Build the wagmi config with RainbowKit's connectorsForWallets or getDefaultConfig.

Keep the current chains, the fallback transports, ssr: true and the equiteez.ethereum storage key, so existing sessions reconnect.

Reuse WALLETCONNECT_PROJECT_ID.

Wallet list, at minimum: MetaMask, Rabby, Coinbase Wallet, WalletConnect, plus injected/EIP-6963 discovery.

App metadata: name "Equiteez", URL, icon.

Provider

Wrap WagmiProvider with RainbowKitProvider, inside the existing React Query provider.

Arbitrum Sepolia (ETHEREUM_CHAIN) stays the initial chain.

Connection flow

Route connect and walletSelection through useConnectModal and useChainModal, and drop the custom picker modal.

Keep the guard against concurrent actions in useEthereumWalletActions, its error mapping (getEthereumErrorMessage) and the isWrongNetwork logic.

Theming

Build a custom RainbowKit theme from the --r-\* tokens in app/styles/redesign.css: colors, radii, General Sans and Inter fonts.

Set the modal z-index to work with our modals. Deposit Funds is a modal, so connecting from inside it has to stack correctly; WalletConnect's z-index is currently 500.

Works on mobile and desktop.

SSR (Remix + Cloudflare Pages)

Import RainbowKit's styles through Remix links/CSS.

Make sure nothing touches window during SSR.

No hydration warnings.

Cleanup

Remove the custom wallet-picker UI and any connector-list code that is no longer used.

Update the tests: useEthereumWalletActions.test.ts, the RDepositFundsModal and IntentsView tests, and useIntentsDeposit.

Out of scope

The Mavryk / Dynamic wallet (WalletProvider, dynamic/\*) and Mavryk authentication.

The non-EVM 1Click wallets: Solana, NEAR, Aptos and Bitcoin (IntentWalletsProvider).

Changes to bridge contract logic (usdtBridge.contract.ts, useUsdtBridge).

Acceptance criteria

[ ] Clicking "Connect" anywhere in the EVM flow (wallet dropdown, Deposit Funds → Any Network) opens the RainbowKit modal with Equiteez theming.

[ ] Users can connect with MetaMask, Rabby, Coinbase Wallet and WalletConnect (QR on desktop, deep link on mobile), and detected EIP-6963 wallets are listed.

[ ] On the wrong network, the switch-network action works through RainbowKit or the existing switchNetwork, with the current error messages.

[ ] A user whose session already exists reconnects automatically after reload.

[ ] Disconnecting from REthereumWalletDropdown works and clears the session.

[ ] The Arbitrum Sepolia USDT → WrapBridge deposit and the 1Click EVM deposit both work end to end with a RainbowKit-connected wallet.

[ ] The modal displays correctly above the Deposit Funds modal on mobile (375px) and desktop.

[ ] No SSR or hydration errors; npm run lint, npm run typecheck, npm run test:run and npm run build all pass.

[ ] The EthereumContext type stays backward compatible, or any change is documented in the PR.

Notes / risks

Version alignment: RainbowKit has strict peer dependencies on wagmi, viem and React Query versions. Pin versions that work together.

WalletConnect: confirm the project ID is set up for production domains, and move it to an env var only if it isn't one already.

Design: we may need a Figma reference for the themed modal, or a decision to use RainbowKit's built-in modal with our tokens applied.

Estimate: about 3–5 SP (integration and theming, plus QA on wallets and mobile).
