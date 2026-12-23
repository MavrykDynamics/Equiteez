# 1Click (NEAR Intents) deposits

"Any Network" is the deposit flow of Deposit Funds (next to "From Mavryk",
which shows the account's Mavryk address; the direct "Bridge From Ethereum"
UI was removed). The
user pays with any asset 1Click supports on twelve networks (eight EVM
chains, Solana, NEAR, Aptos, Bitcoin) and receives the wrapped settlement
token on Mavryk:

```
source asset ─1Click─▶ settlement token (USDT0 on Arbitrum One)
             ─EVM WrapBridge (sponsored forward)─▶ wUSDT on Mavryk
```

The user signs at most one transaction: paying the 1Click deposit address,
from a connected wallet (EVM, Solana, NEAR, Aptos or Bitcoin) or from **any**
wallet or exchange. The shared
Mavryk Bridge ETH backend forwards the swapped tokens into the WrapBridge and
pays that gas, the bridge mints on Mavryk, and the backend confirms the mint.

Contract: [`near-intents/backend.md`](../near-intents/backend.md) (API
`v0.0.9`, prefix `/v1`; Swagger at `GET /docs` labels it 0.1.0). The direct
bridge's tracking is documented in [`bridge-tracking.md`](bridge-tracking.md).

**Exception: our own bridge token.** USDT on Arbitrum Sepolia (the bridge
allowlist pair, `app/consts/usdtBridge.ts`) is listed in the same token menu
but never goes through 1Click: the connected wallet locks it in the EVM
WrapBridge and the bridge mints wUSDT 1:1. See _Direct bridge_ below.

## Configuration

| Variable                   | Default                                | Meaning                                                                                                                                                                             |
| -------------------------- | -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `INTENTS_API`              | —                                      | Required. Backend origin (`https://bridge-api.mavryk.network`) or `/intents-api` with the dev proxy.                                                                                |
| `INTENTS_API_PROXY_TARGET` | —                                      | Dev only: Vite proxies `/intents-api/*` here (the Gateway CORS allowlist has no localhost).                                                                                         |
| `INTENTS_ENV`              | origin of the API                      | Scope of persisted operations; override only if two URLs are the same backend.                                                                                                      |
| `INTENTS_API_MODE`         | `http`                                 | `mock` uses the in-browser simulator.                                                                                                                                               |
| `INTENTS_EVM_RPC_URLS`     | —                                      | EVM RPCs tried before the built-in public ones: comma-separated `<chainId>=<https URL>` (a chain may repeat), e.g. `1=https://…,137=https://…`. Use a keyed provider in production. |
| `INTENTS_SOLANA_RPC_URL`   | `https://api.mainnet-beta.solana.com`  | Solana balances, mint lookups and blockhashes. Use a dedicated RPC in production.                                                                                                   |
| `INTENTS_NEAR_RPC_URL`     | `https://free.rpc.fastnear.com`        | NEAR balances and token storage registration.                                                                                                                                       |
| `INTENTS_APTOS_API_URL`    | `https://api.mainnet.aptoslabs.com/v1` | Aptos balances (view API).                                                                                                                                                          |
| `INTENTS_BITCOIN_API_URL`  | `https://mempool.space/api`            | Bitcoin balances (Esplora).                                                                                                                                                         |

While Deposit Funds is open, the connected wallets' balances of every source
asset are scanned (see _Wallet holdings_): about two public RPC calls per EVM
chain (one ERC-20 multicall, one native balance), cached for 30s, plus one
read per asset of a connected Solana, NEAR, Aptos or Bitcoin wallet (at most
four at a time).

The EVM source chains (`INTENTS_EVM_CHAINS`: Ethereum, Arbitrum One, Base, OP,
Polygon, BNB, Avalanche, Gnosis) are registered in wagmi so a connected wallet
can read balances and send. Each chain tries its RPCs in order (viem
`fallback`): `INTENTS_EVM_RPC_URLS` first, then two or three public RPCs that
accept browser requests (`INTENTS_EVM_PUBLIC_RPC_URLS` in
`app/consts/intents.ts`). viem's defaults are not used for Ethereum
(`eth.merkle.io` rate-limits browsers, surfacing as CORS errors) and Polygon
(`polygon-rpc.com` no longer serves free traffic). The direct bridge chain
(Arbitrum Sepolia) stays first.

### Metadata and availability

`GET /v1/metadata` (schemaVersion 2) is the only catalog. It is resolved in
`resolveIntentCatalog`:

1. **Settlement token.** Only `defaultSettlementToken`, matched by ID and
   version in `settlementTokens`. No selector and **never a fallback**: no
   default → "not enabled on this deployment". Its `destinationAsset` is what
   the user receives; the display symbol comes from Equiteez token metadata,
   else the bridge naming (`USDT0` → `wUSDT`, `USDC` → `wUSDC`). Different
   decimals in Equiteez metadata disable the flow.
2. **Flags.** `admissionPaused` → paused; `catalog.stale` → "being updated";
   `previewSupported: false` → prices unavailable.
3. **Source assets.** Every entry on a network in the static table
   (`app/lib/intents/intentNetworks.ts`) whose `family` and `evmChainId`
   agree with it; unknown networks/families/kinds are hidden, and so is the
   settlement asset itself. `assetId` is opaque and the key; symbols are not
   unique (duplicates show their contract in the picker).

Metadata is cached a minute and refetched when the user starts the review.

### Direct bridge

`INTENT_BRIDGE_OPTION` (`app/lib/intents/intentBridge.ts`) is a synthetic
source option built from the bridge allowlist: USDT on Arbitrum Sepolia
(`INTENT_BRIDGE_NETWORK`, key `arbsep`, not in the 1Click network table) with
`route: "bridge"`. `useIntentsDeposit` always lists it first; 1Click assets
follow only while the catalog is `available`. The form never waits on the
metadata: while it loads the bridge is already usable ("Loading more
networks…" in the token menu). When 1Click is off (metadata failed, disabled,
paused or empty) `isBridgeOnly` is set and the deposit goes on with this
option alone: the details step says other networks are unavailable (with Try
Again after an error), the token menu lists only the bridge token, and the
wallets step drops "pay from any wallet or exchange", since the bridge is sent
from the connected EVM wallet.

| Step    | 1Click asset                                | Bridge option                                                                                                                                                                                                                           |
| ------- | ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Form    | Preview, minimum, fee, slippage, refund     | Receive = amount (1:1), network fee (`useUsdtBridgeEstimate`), "3–5 min"; no slippage or refund address. Amounts need at most 6 decimals (wUSDT). Needs the EVM wallet from step 1 ("Connect EVM Wallet" otherwise), also in mock mode. |
| Review  | `IntentsQuoteView` after a fresh preview    | `IntentsBridgeReviewView`, opened locally (`bridgeReview`); nothing is created on a backend.                                                                                                                                            |
| Confirm | `POST /v1/operations`, deposit address      | Switch the wallet to Arbitrum Sepolia if needed, then `ethereumWallet.bridge.submit`: approve (only when the allowance is short) and `wrapToken`. Errors (rejected signature, failed switch) stay on the review.                        |
| Sent    | Deposit Submitted, then `IntentsStatusView` | Once the lock hash exists: Deposit Submitted, then `IntentsBridgeStatusView` (shared `DepositStatusView`) on the widget's bridge model; "Check Again" when a confirmation could not be read.                                            |

The widget card of the running bridge deposit is held while the modal shows
it, as for 1Click. Closing the modal resets the review; a deposit already
sent keeps publishing to the widget.

### Mock backend

`app/lib/apis/intents/intents.mock.ts` implements the same contract with
mainnet-shaped assets (SOL, BTC, ETH, USDC on Base and Arbitrum, NEAR, ZEC on
NEAR, APT, plus an unknown `tron` entry that must stay hidden), fixed USD
prices, a 0.3% fee and a 0.004 USDT0 withdraw fee. It validates refund
addresses per network, answers `AMOUNT_TOO_LOW/HIGH`, replays idempotent
creations (`IDEMPOTENCY_CONFLICT`, foreign capability → 404), publishes
instructions 1.5s after creation (Bitcoin: 2h funding window, 1h before the
deadline), and after **Simulate Deposit** runs OBSERVED +0s, SWAP +3s,
VERIFYING +8s, DELIVERY_VERIFIED +12s, FORWARDING +16s, WRAPPED +22s,
settlement CONFIRMED +32s. State is kept in `sessionStorage`. Force branches
with `?intentsMock=reject|expire|paused|memo|unavailable|previewBusy|refund|incomplete|review|untracked|stale|admissionPaused|noToken`.
Wallet transfers are disabled in mock mode (the networks are mainnets).

## Code map

| Concern                                                                  | Location                                                                                                                                                                   |
| ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Contract (zod), HTTP client, mock                                        | `app/lib/apis/intents/`                                                                                                                                                    |
| Network table, refund address formats, explorers                         | `app/lib/intents/intentNetworks.ts`                                                                                                                                        |
| Metadata → catalog, amount/slippage/recipient checks                     | `app/lib/intents/intentCatalog.ts`                                                                                                                                         |
| Preview helpers, request key, error copy                                 | `app/lib/intents/intentQuote.ts`                                                                                                                                           |
| Capability + idempotency key generation                                  | `app/lib/intents/intentCapability.ts`                                                                                                                                      |
| Record model, merge, closure/receipt/mismatch rules                      | `app/lib/intents/intentOperation.ts`                                                                                                                                       |
| EVM funding call shape, blockers, error classification                   | `app/lib/intents/intentFunding.ts`                                                                                                                                         |
| Non-EVM wallet adapters (lazy, browser only)                             | `app/lib/intents/wallets/{solana,near,aptos,bitcoin}/`                                                                                                                     |
| Connected non-EVM wallets per network                                    | `app/providers/IntentWalletsProvider/`                                                                                                                                     |
| Funding runner (EVM and wallet senders), "I've sent it", mock simulation | `app/contracts/intentsFunding.contract.ts`, `useIntentsFunding`                                                                                                            |
| Persisted store, GET tracker, widget mapping, receipts                   | `app/providers/TransactionsProvider/intent*.ts`                                                                                                                            |
| Metadata and preview queries                                             | `app/hooks/useIntentsCatalog.ts`, `useIntentsPreview.ts`                                                                                                                   |
| Modal orchestration                                                      | `app/hooks/useIntentsDeposit.ts`                                                                                                                                           |
| Modal shell, step and picker state                                       | `DepositFunds/RDepositFundsModal.tsx`                                                                                                                                      |
| Views                                                                    | `DepositFunds/components/Intents{View,WalletsStep,DetailsStep,SourceWalletField,TokenMenu,SlippageControl,PickerView,QuoteView,FundingPanel,SubmittedView,StatusView}.tsx` |
| Network grouping                                                         | `app/lib/intents/intentGroups.ts`                                                                                                                                          |
| Direct bridge option, destination, network                               | `app/lib/intents/intentBridge.ts`, `INTENT_BRIDGE_NETWORK` in `intentNetworks.ts`; pair from `app/consts/usdtBridge.ts` + `bridgeAllowlist.basenet.json`                   |
| Direct bridge review and status                                          | `DepositFunds/components/IntentsBridge{ReviewView,StatusView}.tsx`; run and tracking in `useUsdtBridge`                                                                    |
| Wallet holdings: scan plan, held/empty/unknown, picker filtering         | `app/lib/intents/intentHoldings.ts`                                                                                                                                        |
| Wallet holdings scan (EVM multicall, non-EVM adapters, cache seeding)    | `app/hooks/useIntentWalletHoldings.ts`                                                                                                                                     |
| Token titles, token picker listing (holdings filter)                     | `DepositFunds/components/intentPickers.ts`                                                                                                                                 |

## Screens

Figma: Equiteez 2.0, section "NEAR Intents – Final Version"
(node `9050:51469`), plus the designer notes (node `9331:75505`). The method
tabs show on step 1 only.

| Screen            | Shows                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Step 1. Connect   | "Send from": an optional EVM wallet ("Connect Wallet" opens the RainbowKit modal; "Any Wallet · Not Connected" until connected). "Deposit to": "Your Mavryk Wallet", required. Continue needs only the Mavryk wallet (the design greys it until both are connected; paying from SOL/BTC/NEAR/APT wallets or an exchange needs no EVM wallet). With an EVM wallet, the hint names the networks where it holds source assets, or says it holds none.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Step 2. Deposit   | From → To card (sending wallet, or "Any Wallet"), "Send From" for non-EVM networks (connect that network's wallet, optional), the Send card (token pill opens the token menu; balance and Max), the Receive card (expected amount and Mavryk balance), the refund address when no wallet sends, then Minimum received, Fee, Max slippage (0.10/0.25/0.5/1/3% or a custom 0.01–50%) and Estimated Time.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Token menu        | One list of tokens on every network (network badge and name on each row), search, symbol chips. With a connected wallet that holds source assets, only held tokens are listed (see _Wallet holdings_).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Wallet picker     | Wallets of a non-EVM network (detected first, others link to their install page); replaces the modal content.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Review / deposit  | Review Deposit: Receiving → To card, then one card with You Send and Minimum Received; "Show Details" adds From, Network, Fee, Max slippage, Estimated Time, "Refunds go to" (only when not the sending wallet) and the refund fee (only when not zero). **With a connected wallet** (`isWalletSend`), Confirm Deposit creates the operation and the wallet is asked as soon as the address is published ("Confirm In Your Wallet"); a rejection stays on the review with Confirm Deposit (asks again) and "Pay from another wallet" (opens the deposit screen, `showDepositAddress`). **Without one** (or in mock mode, or a memo the wallet cannot attach): "Preparing your deposit address…", then the deposit screen: QR code, network, exact amount (copy), deposit address (copy), memo when required, "Send within" countdown, refund address, exchange-fee warning, operation ID. Actions: Send from <wallet>, I've sent the deposit, Simulate Deposit (mock). Before funding, a backend `issue` shows here (`getIntentsOperationView`): a waiting one as a "Please wait" note, `FUNDING_PAUSED` hides the send actions, `CONTACT_SUPPORT` stops with the operation ID (no new quote), and a rejected quote returns to the form with the issue's reason. The WrapBridge review uses the same card (Fee = network fee; "Approve USDT In Your Wallet" / "Confirm In Your Wallet" while signing). |
| Deposit Submitted | Shown once when this modal sent the deposit (broadcast, confirmed or "I've sent it"): View Details or Explore Assets; X closes (the widget keeps tracking). Resumed operations and sends needing attention go straight to the status.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Status            | "Processing Your Transaction…" / "Transaction Completed!" / "Deposit Needs Attention", "Deposit [≈]X wUSDT", the three widget steps. Each step has a dropdown with its transactions (open while it runs, closed once complete, toggleable): Payment Confirmed (sent amount, funding/lock tx, operation ID), Sending To Mavryk (1Click delivery, sponsored forward, wrap events), Complete (Mavryk mint). Alerts for warning/error states, "You can close this window" while running, Minimize & Explore + Start a new deposit, Start Investing on success, Close for other final states.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| CTAs              | Explore Assets, Minimize & Explore and Start Investing close the modal and go to the home page's asset list, except on an asset's trade page (`/trade/…`), where they only close it. The widget's success card links to the home page.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |

## Wallet holdings

Once a wallet is connected, the token menu lists only what it can pay with
(`useIntentWalletHoldings`, `intentHoldings.ts`, `getIntentTokenListing`). Reads go to the networks,
not the wallet, so MetaMask, Rabby, WalletConnect and the others behave the
same.

- **EVM** (connected in step 1): every EVM source asset on every configured
  chain, as one `multicall` of ERC-20 `balanceOf` and one native
  `getBalance` per chain. The token menu then lists only held EVM assets.
- **Solana, NEAR, Aptos, Bitcoin**: their wallets connect after a token on
  that network is picked, so these networks' tokens are **always listed**.
  Once a wallet is connected (for the page session), its network's assets are
  scanned through the adapter's `getBalance`; the token menu then lists only
  that network's held tokens.
- Held means a balance `> 0`. An asset whose read failed, or a network whose
  scan failed, stays listed: nothing unchecked is hidden.
- Filtering starts only when something is held. While scanning, the menu
  shows "Checking your balances…"; if the EVM wallet holds nothing,
  everything is listed with a note that another wallet or an exchange can
  pay. Held rows show their balance.
- "Show all tokens" lifts the filter, so paying from another wallet or an
  exchange stays possible.
- Until the user picks an
  asset (and before an amount or refund address is entered), the form starts
  from the first held asset in network order. An explicit pick is never
  overridden.
- Scanned balances seed the per-asset balance query
  (`["intents", "balance", assetId, owner]`), so the Send card shows them
  without another read.
- The scan runs only while the modal is open and the catalog is available;
  it also runs against the mock backend (reads only).

## Access

- The recipient's wallet type must allow `bridge.deposit` in the wallet
  capability registry (`app/providers/WalletProvider/capabilities.ts`). Email
  (Dynamic) wallets are gated: unless `DYNAMIC_DIRECT_ENABLED` lists it, the
  form shows "Not available for email wallets yet." and review stays off
  (`sessionError` in `useIntentsDeposit`).
- Metadata and previews are public. Operation calls send
  `Authorization: Bearer <capability>`: 32 random bytes, base64url without
  padding, generated for every operation. The RWA token and cookies are never
  sent; only `Authorization`, `Content-Type` and `Idempotency-Key` are, as the
  Gateway allows.
- The capability, `Idempotency-Key` and exact request body are persisted
  **before** the first POST and reused for every retry (network errors, 5xx,
  429). Only a definitive 4xx (nothing created) leads to a fresh scope.
- The capability is never logged, put in URLs or shown; axios errors are never
  rethrown (their config holds the header).

## Lifecycle

1. **Form.** Asset, amount (raw units, wallet balance when sending from an EVM
   wallet; there are no backend limits), slippage (10/25/50/100/300 bps or a
   custom 1–5000 bps, default 1%), the Equiteez account as the `mv1` recipient, and a **refund address
   on the source network**: the sending wallet's account (the wagmi wallet for
   EVM assets, the network's own wallet otherwise), or a pasted address
   validated per network (§7) and explicitly confirmed.
2. **Preview.** `POST /v1/quotes/preview` with exactly seven fields, debounced
   700ms, keyed by the inputs (late answers for old inputs are never shown),
   not retried automatically (≈10 a minute).
3. **Review.** Refetches metadata and the preview, then fixes the request with
   `acceptedMinAmountOut = bridgeableMinAmountOut` of that preview. On
   Confirm, a preview past `expiresAt` is fetched again; a different minimum
   is shown with "The price changed" for a new confirmation.
4. **Create.** Save the record, then `POST /v1/operations` → 202. The response
   must echo the request (EVM refund addresses come back lower-cased) or it is
   never funded. The operation starts at `PREPARING_QUOTE`.
5. **Deposit screen.** Shown only for `fundingStatus: AVAILABLE` with
   instructions matching the request (network, asset, exact amount,
   `bridgeableMinAmountOut ≥ accepted`). `QUOTE_REJECTED` or expiry before
   funding returns to the form; `PAUSED` shows "Do not send". Once published,
   input changes no longer clear the screen (the user may already have paid).
6. **Fund.** With a wallet reviewed for the deposit, the hook asks it
   automatically, once per operation, as soon as the instructions are ready
   (`isWalletSend`, `useIntentsDeposit`); retries after a rejection are the
   user's. One runner for every wallet: check the reviewed account, re-read
   the operation (same `quoteId`, ≥15s before `fundingExpiresAt`, no memo),
   check the balance, save `prompted`, then ask the wallet. The transfer goes
   to `depositAddress`, never `forwarderAddress`.
   - _EVM (wagmi):_ native transfer or ERC-20 `transfer`; switches chain;
     waits for the receipt (repriced replacements kept).
   - _Solana (Wallet Standard: Phantom, Solflare, Backpack, …):_ a
     SystemProgram transfer, or SPL `transferChecked` into the deposit
     address's associated token account (created idempotently; classic or
     Token-2022). SOL must cover the fee and any account rent first.
   - _Aptos (AIP-62 Wallet Standard: Petra, Nightly, Pontem, …):_
     `aptos_account::transfer` (APT), `transfer_coins` (coin types) or
     `primary_fungible_store::transfer` (fungible assets). Mainnet and
     `signAndSubmitTransaction` 1.1 required.
   - _Bitcoin (sats-connect: Xverse, Unisat, Fordefi, `btc_providers`):_ one
     `sendTransfer` in satoshis from the payment address; the wallet picks
     inputs and fee. Mainnet addresses only.
   - _NEAR (wallet-selector: Meteor, HERE):_ a Transfer of NEAR, or
     `ft_transfer` (1 yocto) with `storage_deposit` first when the deposit
     account is not registered. Redirect wallets are not offered.
   - Non-EVM networks have no receipt wait: the deposit stays `broadcast`
     until 1Click reports it. Wallet adapters load lazily and are not in the
     PWA precache.
   - _Any other wallet or exchange:_ the user pays the address and taps
     "I've sent the deposit" (`fundingState: external`). 1Click detects the
     deposit itself; there is no hash registration.
7. **Track.** The modal switches to the status view; the global widget shows
   the same model.

### Never sending twice

Only `not_started` and `rejected` allow a wallet request or "I've sent it".
A wallet error counts as `rejected` only for an explicit rejection (code
4001 / -32000 or rejection wording); anything else after the wallet was asked
is `unknown`, because it may have been broadcast.
`prompted`, `broadcast`, `confirmed`, `unknown`, `reverted` and `external`
never prompt again, and `fundingStatus: OBSERVED` hides the send actions. Only
an explicit new deposit creates a new operation with a new capability and key.

### Polling

Interval = the operation's `retryAfterMs` (5s), clamped to 1.5–60s with ±10%
jitter. Errors back off from 5s; 429/503 honour `Retry-After`. Three 404s in a
row mark access as lost (the record is kept for support). A deposit screen the
user left is still polled until its funding window closes, and a deposit sent
elsewhere until 30 minutes after it (late deposits are tracked). Polling stops
on arrival, quote rejection, a reported refund of the swap (`refund.scope`
`FULL` or absent; an `EXCESS` refund leaves the deposit going), settlement for
an unexpected token, or 2h after WRAPPED with `settlement: NOT_TRACKED`. It
pauses while the tab is hidden.

### Live updates

`INTENT_OPERATION_UPDATED` on the notifier's `wallet` channel (bridge backend
v0.1.5, notifier v0.3.5) only brings the next read forward
(`IntentOperationsTracker.refreshOperation`, wired in `TransactionsProvider`).
Only `payload.operationId` is read: the payload is never shown as state.
Frames for another wallet or an operation this session does not hold are
ignored; one it holds but stopped polling is read once. `Retry-After` still
applies, a change announced during a request triggers one more read, and every
open operation is read once on each socket (re)connect, since missed frames
are not replayed. The inbox is not refetched for this event. Polling stays.
Spec: `near-intents/new-status-events.md`.

### Persistence and isolation

`localStorage` key `equiteez:intents:v3:<env>:<account>`. v2 (route-based
Basenet rehearsal) and v1 records are not read. Unreadable data is kept and
tracking falls back to the session. Records from other tabs are merged.
Settled records older than 14 days are pruned. There is no cross-device or
cross-client discovery: the backend has no list endpoint.

## Progress mapping

Both deposit routes use the same three steps (Payment Confirmed → Sending To
Mavryk → Complete); for the WrapBridge, the lock's source confirmations are
step 1 and validator signing is step 2. The widget card (304px wide, 153px
token field, 12px before the address) shows what arrives on Mavryk with the
token logo: the minted amount once confirmed, else "≈" the reviewed
estimate, else the amount sent.

| Backend                                                                                                                               | Widget                                                                                                                       |
| ------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| wallet broadcast/confirmed, `external`, `AWAITING_DEPOSIT`                                                                            | Step 1 Payment Confirmed ("Waiting for 1Click to detect your deposit on …")                                                  |
| `fundingStatus: OBSERVED`, `SWAP_IN_PROGRESS`, `VERIFYING_DELIVERY`, `DELIVERY_VERIFIED`, `FORWARDING`                                | Step 2 Sending To Mavryk (description says which)                                                                            |
| `WRAPPED` + settlement `PENDING`                                                                                                      | Step 3 Complete, "Waiting for Mavryk confirmation"                                                                           |
| `WRAPPED` + settlement `NOT_TRACKED`                                                                                                  | Step 3, neutral, dismissible                                                                                                 |
| settlement `CONFIRMED` for the expected FA2, or correlated bridge data                                                                | "Deposit Complete — X wUSDT is ready. Explore assets"                                                                        |
| attention `RETRYING`, `PROVIDER_UNAVAILABLE`, `SETTLEMENT_TOKEN_PAUSED`, `SOURCE_PAUSED`, `REFUND_PENDING`                            | Extra copy on the current step                                                                                               |
| attention `MANUAL_REVIEW`/`RECONCILE_REQUIRED`, delivery `AMBIGUOUS`/`RECONCILE_REQUIRED`, forwarding/settlement `RECONCILE_REQUIRED` | "Deposit under review" warning with the operation ID                                                                         |
| attention `DEPOSIT_INCOMPLETE`                                                                                                        | "Incomplete deposit" warning, no top-up                                                                                      |
| `issue` (v0.1.5), `userAction: WAIT` (delays, retries, pauses)                                                                        | Its copy on the current step, in place of the attention copy                                                                 |
| `issue`, `userAction: CONTACT_SUPPORT`                                                                                                | Its "Deposit under review" warning with the operation ID, before or after funds are seen                                     |
| `issue`, `userAction: CHECK_REFUND` (refund reported without an amount)                                                               | "Refund reported" warning, not final                                                                                         |
| `refund` reported (`scope` `FULL` or absent)                                                                                          | Final "Refund reported" warning (provider report)                                                                            |
| `refund.scope: EXCESS`                                                                                                                | A note on the current step; the deposit goes on                                                                              |
| funding `EXPIRED` after a send                                                                                                        | "Do not send it again; a late deposit is still tracked"                                                                      |
| unknown enum values                                                                                                                   | "Status not recognised" warning; an unknown `issue` value never blocks (it falls back on `userAction` with the operation ID) |
| `prompted` (after reload) / `unknown` / `reverted`                                                                                    | "Check your wallet" warnings                                                                                                 |

1Click `SUCCESS`, EVM `WRAPPED` and signer votes are never success.

## Receipt

Primary: `settlement.status === "CONFIRMED"` with at least one mint and
`tokenAddress`/`tokenId` equal to the destination recorded from metadata. A
confirmed mint on another token is a warning, never success.

Fallback for `NOT_TRACKED`: the join keys are the ERC20WrapAsked identities
`forwarding.bridgeEvents[].transactionHash:logIndex` (and the
`settlement.mints[]` wrap identities), matched against the direct bridge's
verified records. Funding and delivery hashes are never passed to the bridge
store.

On arrival the existing wallet/portfolio/activity/notification queries are
invalidated (also once on WRAPPED), once, guarded by a persisted `announced`
marker. The widget's "Deposit Complete" card is the arrival notice: there is
no separate success toast (WrapBridge stall warnings stay toasts).

## Not yet supported

- Sending memo deposits from a non-EVM wallet (none today: every network is
  `SIMPLE`); they are paid from the deposit details instead.
- Redirect-based NEAR wallets (MyNearWallet) and Aptos wallets limited to
  `signAndSubmitTransaction` 1.0.
- Restoring non-EVM wallet connections after a reload (the user reconnects;
  tracking never needs the wallet).
- A settlement-token selector: the contract allows only the default token.

## Tests

`npx vitest run app/lib/apis/intents app/lib/intents app/contracts/intentsFunding.contract.test.ts app/hooks app/providers/TransactionsProvider app/routes/_index`

`app/hooks/useIntentsDeposit.integration.test.tsx` runs EVM wallet, Solana
wallet (fake adapter) and Solana manual deposits against the mock backend and
the real tracking providers, with wagmi mocked at the action boundary. Each
adapter in `app/lib/intents/wallets/` is tested against a fake wallet and a
fake network reader.
