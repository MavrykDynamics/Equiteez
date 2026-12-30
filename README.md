# Welcome to Remix + Vite!

📖 See the [Remix docs](https://remix.run/docs) and the [Remix Vite docs](https://remix.run/docs/en/main/guides/vite) for details on supported features.

## Typegen

Generate types for your Cloudflare bindings in `wrangler.toml`:

```sh
npm run typegen
```

You will need to rerun typegen whenever you make changes to `wrangler.toml`.

## Development

Run the Vite dev server:

```sh
npm run dev
```

To run Wrangler:

```sh
npm run build
npm run start
```

## Ethereum wallet connection

`EthereumProvider` exposes Ethereum wallet state and actions through
`useEthereumContext()`. Render `REthereumWalletDropdown` beside the source
amount; `connect()` opens that selector through provider state.
`signOut()`, `switchNetwork()`, and `refreshBalance()` manage the connection.
Ethereum state is independent of the Mavryk `UserProvider` and authentication.

The dependency declarations include `wagmi@2.19.5` and `viem@2.52.2` from the
reference bridge. Run `npm install` to install them and update `package-lock.json`.
Do not override `pino` for `@walletconnect/logger`: Wagmi's WalletConnect
connector uses logger 2.x, which needs its own `pino` 7. Forcing `pino` 10 on it
breaks WalletConnect pairing.

- Network: Arbitrum Sepolia (chain ID `421614`).
- Deposit asset: the bridge's Mock USDT test token (`USDT` in the bridge
  allowlist, see below). Metadata comes from the contract;
  balances refresh every 15 seconds while the app is visible. `Max` uses the
  token balance rounded down to six decimals, the precision available on Mavryk.
- Wallets: installed Ethereum wallets and WalletConnect QR/mobile connections.
  Approved sessions reconnect on page reload. A wrong network requires a
  switch to Arbitrum Sepolia before continuing.
- Optional build-time configuration: `ETHEREUM_RPC_URL` overrides the public
  Arbitrum Sepolia RPC (`https://sepolia-rollup.arbitrum.io/rpc`); `WALLETCONNECT_PROJECT_ID` overrides the temporarily shared bridge
  project ID. The WalletConnect project must allow the deployed Equiteez origin.

## 1Click (NEAR Intents) deposits

Behind a build-time flag; off by default. Lifecycle, contract and limitations: [`docs/intents-deposits.md`](docs/intents-deposits.md); plan: [`near-intents/plan-intents.md`](near-intents/plan-intents.md).

- `INTENTS_DEPOSIT_ENABLED=true` adds the **Swap From Any Chain** tab to Deposit Funds.
- `INTENTS_API` is the shared 1Click backend origin (requests go to `<origin>/v1/...`).
  The Equiteez RWA token is not forwarded to it.
- `INTENTS_API_MODE=mock` uses the in-browser simulator (`app/lib/apis/intents/intents.mock.ts`)
  instead of `INTENTS_API`. Force branches with `?intentsMock=refund|expire|busy|sponsorship|fail|below`.
  `INTENTS_MOCK_DEPOSIT_ADDRESS` sets the testnet address the mock asks the wallet to fund.
- `INTENTS_SEPOLIA_RPC_URL` optionally overrides the public Sepolia RPC used for that source chain.

## USDT bridge deposits

`app/consts/usdtBridge.ts` builds the single Arbitrum Sepolia → Basenet pair from
the Equiteez bridge allowlist. The committed snapshot
`app/consts/bridgeAllowlist.basenet.json` comes from
`https://test.eqtz-admin.equiteez.com/equiteez-bridge-allowlist-basenet.json`; the
admin host sends no CORS headers, so the app never reads it at runtime. Refresh it
with `npm run sync:bridge-allowlist` (it skips a change of `updated_at` alone) and
ship the diff. The import fails if the snapshot lacks the ERC-20 `USDT`, the FA2
`wUSDT`, a wrapped bridge, or names another chain than Arbitrum Sepolia / basenet.

- Source: `evm.tokens` `USDT` (Mock USDT, 18 decimals).
- Arbitrum Sepolia wrap bridge (`wrapToken`): `evm.wrapped_bridges[0]`. The EVM
  minter bridges have no `wrapToken` and are not used.
- Mavryk destination: `mavryk.tokens` `wUSDT` (Tether USDT, FA2, 6 decimals).
- The Mavryk bridge contracts mint on their own; the frontend does not call them.
  No other token pairs are imported.
- Deposit Funds → Any Network offers this USDT first ("Arbitrum Sepolia"): it is
  sent through the wrap bridge, not 1Click (see `docs/intents-deposits.md`).
- Primary purchases still quote in the launchpad's previous wUSDT
  (`KT1Pn5Zpx1bJx5H51btk92pfwvUMCKtp2Q2v`, `PRIMARY_PURCHASE_QUOTE_TOKEN`) until
  the launchpad is migrated.

Arbitrum Sepolia's base fee sits around 0.02 gwei, so approvals and `wrapToken`
are submitted with a max fee of at least `USDT_BRIDGE.minMaxFeePerGas`
(0.025 gwei); a higher network estimate is kept unchanged.

`Deposit Funds` requires both connected wallets. The source wallet must use
Sepolia; the receiving Beacon account must use Basenet. The provider checks the
accounts and network before each signature. `usdtBridge.contract.ts` checks the
live balance, decimals and allowance, confirms exact ERC20 approval when needed
(resetting insufficient nonzero allowance first), then confirms
`wrapToken(address,uint256,bytes)` on the Ethereum wrap bridge. The token address
is lowercased; the recipient is encoded as UTF-8 address text bytes. No Mavryk
signature or claim is required for this direction.

Amounts stay in BigNumber/bigint, with at most six entered decimal places so the
same amount is representable on both chains. The second field is a read-only
1:1 estimate, matching the reference flow and its currently configured zero
wrapping fee. Ethereum gas is shown by the wallet. This estimate is not a live
fee quote.

The destination balance uses the bridge's wUSDT token, **not** Equiteez's distinct
USDt contract `KT1VAymHKvx9oreDRqN22rf2huuYiV5ofe34`. `TokensProvider` preserves
API metadata and adds a fallback for the bridge token so existing balance
normalization can recognize it. Trading/withdrawal stablecoin settings are unchanged.

Bridge status survives closing the modal within the current app session. A
receipt timeout retains the hash and offers **Check Confirmation**, without
resubmitting the lock. Reverted or cancelled transactions are errors. Ethereum
confirmation is shown as **request submitted / waiting for arrival**; there is
no transaction-correlated validator or Mavryk mint-status API in the reference
repo, so the UI does not claim destination settlement. Reloading the page clears
the in-memory status; use the Ethereum transaction link to inspect a sent request.

Validate the contract flow with:

```sh
npm run test:run -- app/contracts/usdtBridge.contract.test.ts
```

## Deployment

> [!WARNING]  
> Cloudflare does _not_ use `wrangler.toml` to configure deployment bindings.
> You **MUST** [configure deployment bindings manually in the Cloudflare dashboard][bindings].

First, build your app for production:

```sh
npm run build
```

Then, deploy your app to Cloudflare Pages:

```sh
npm run deploy
```

[bindings]: https://developers.cloudflare.com/pages/functions/bindings/
