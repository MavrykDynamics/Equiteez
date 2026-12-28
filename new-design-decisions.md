# New Deposit Funds design: decisions to review

MAV-4155, finalized NEAR Intents design
([flow](https://www.figma.com/design/BUi8cpmqEP2fodbMZw58ko/Equiteez-2.0?node-id=9791-2231&m=dev),
[designer notes](https://www.figma.com/design/BUi8cpmqEP2fodbMZw58ko/Equiteez-2.0?node-id=9830-46039&m=dev)).

Only the UI changed. Bridge hooks, services, contracts and API calls are as
they were. Wherever the design was unclear, or needed something the UI doesn't
have, I took the option described here.

- **Part 1**: choices that change what the user sees or does. Please check these.
- **Part 2**: parts of the design that need work outside the UI, so they are not built.
- **Part 3**: smaller choices, for reference.

## 1. Please check

### 1.1 Price protection starts at 1%, not 0.1%

- **Design:** "Auto (0.1%)".
- **Now:** "Auto (1%)". The default lives in the deposit hook, so I left it.
- **To decide:** should the default become 0.1%? A lower limit protects the
  price better, but more deposits would be cancelled or refunded.

### 1.2 Changing price protection in the review asks for a new price

- **Design:** the setting is editable on the review screen.
- **Now:** it is. The hook builds a review only from the form, so each change
  cancels the review and prepares a new one, while the old one stays on screen
  with "Refreshing The Rate…".
- **Risk:** each change costs extra price requests, and the service allows
  about 10 a minute. A hook method that reprices an open review would be cleaner.
- In Step 2 the setting shows only when getting a price failed.

### 1.3 The review timer shows the real time

- **Design:** 15:00.
- **Now:** the time the service really holds the price: up to 30 seconds in the
  review, about 10 minutes once the deposit is prepared. It turns red for the
  last 10 seconds.
- When it runs out nothing refreshes by itself: Confirm gets a new price, and
  if the amount changed, the user checks it first. The text says so.
- No timer for USDT on Arbitrum Sepolia: its rate is fixed at 1:1.

### 1.4 External wallet: the address comes after the amount

- **Design:** the address appears as soon as the coin and network are picked.
- **Now:** coin and network → amount and refund address → review → "Get Deposit
  Address" → address and QR code. The service creates an address only for an
  exact amount and a refund address.
- I changed the hint, which promised the address "once both are set".
- The address screen can't change the coin or network, because the address
  belongs to one deposit. It adds what the user needs to pay correctly: Send
  exactly, Send within, refund address and operation ID.
- "I've Sent The Deposit" stays. It starts tracking right away; without it, a
  deposit is only noticed when the service reports it.

### 1.5 Refund address

- **Design:** no field for it.
- **Now:** the field and its confirmation checkbox stay whenever no connected
  wallet can take the refund: the external flow, and networks whose wallet is
  not connected. The service requires the address, and a wrong one loses money.

### 1.6 Two links that are not in the design

- "Start a new deposit" on the Processing screen. It goes back to Step 1.
- "Pay from another wallet" after a rejected wallet request.

Both existed before, and removing them would take away a way out. Tell me if
they should go.

### 1.7 Step 1 without a Mavryk wallet

- **Design:** assumes the Equiteez (Mavryk) wallet is connected.
- **Now:** a note with "Connect Mavryk Wallet" shows above the two options, and
  the options are disabled until it is connected. "From Mavryk" shows the same
  note in place of an empty QR code.

### 1.8 Step 1 with an EVM wallet already connected

"Connect Wallet" goes straight to Step 2 and skips the wallet list. "Change" in
Step 2 opens the list.

### 1.9 Connecting on phones

- **Design:** the wallet list is drawn for desktop only.
- **Now:** phones keep RainbowKit's own window, because it opens the wallet
  apps. "Change" on a phone disconnects the wallet and returns to Step 1.

### 1.10 "Picked for your deposit"

There is no recommendation service. It shows the first three marketplace assets
that have an image, and says "shares" for every kind of asset.

## 2. Needs work outside the UI

| Design                                                                        | Now                                                                                         | What it needs                                           |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| Minimum deposit and "Below Minimum"                                           | The service's own "amount too low" error                                                    | Minimum per token in the service metadata               |
| Fiat value next to each token                                                 | Token balance only                                                                          | Prices for the source tokens                            |
| Full coin names, token standards, arrival time per network                    | Symbol and network name                                                                     | These fields in the metadata                            |
| Rate as soon as a token is picked                                             | Shows after the amount (and the refund address, if needed)                                  | A price request without an amount                       |
| Phantom in the wallet list                                                    | Listed only if the browser has it installed                                                 | Adding it to the RainbowKit wallet list in the provider |
| "From Mavryk": Processing, Complete and the widget                            | Restyled address screen only                                                                | Detecting incoming Mavryk transfers                     |
| "Arrival" time on the Processing screen                                       | Shown for the direct bridge, missing for NEAR Intents                                       | Keeping the time estimate with the saved deposit        |
| All stage names in the widget                                                 | The widget knows only the step, so it shows one name per step. The modal shows all of them. | Passing the detailed stage to the widget                |
| Transaction Details: sent amount, wallet, route, one transaction ID per stage | Value, networks and one transaction ID                                                      | These fields in the activity API                        |

## 3. Smaller choices

**Connecting**

- The wallet list uses the same wallet connections as RainbowKit's window; only
  the look is new.
- Picking a wallet always asks it again, so the user can choose another account.
- "Get A Wallet" and "Wallet Isn't Installed" have no frame. I built them in the
  same style.
- The QR code has square modules, since our QR library can't draw round ones.

**Step 2**

- The token stays "Select Token" until the user picks one. The hook always has a
  default token selected, but showing it would look like the user's choice.
- The "wrong network" message is gone: the wallet is asked to switch by itself.
- If the connected wallet can't send a token on its network, a note says a
  deposit address follows.
- Fees moved to the review details.
- Missing token and network logos show a letter.

**Review and progress**

- For USDT on Arbitrum Sepolia, "Powered by" and "Route" say mBridge, not NEAR
  Intents.
- The names in "How It Works" are plain text, not links.
- The design's short stage names show while all is normal. If the service
  reports a delay, a refund or a problem, its own message shows instead.
- "Confirming your deposit…" (the first stage in the widget) is my wording.

**Widget**

- The "Deposit Received" message has an X and no "Explore assets" link. It still
  closes by itself after 5 seconds.
- It is 344px wide as in the design; running cards stay at 310px. The heavy
  shadow is left out because the widget area would cut it off.
- Direct bridge deposits now show wUSDT, the token that arrives, not USDT.
- The widget shows the exact amount (≈ 4,984.996); the modal rounds estimates
  down to cents (≈ 4,984.99).

**From Mavryk**

- "~15 sec" is a fixed text, not a measurement.

**Transaction Details**

- "Type" keeps Bridge In / Bridge Out, as in the activity table. The design says
  "Deposit", but the same window also shows withdrawals.
- The activity table itself is unchanged.

**Layout**

- Every screen uses the shared popup header, so phones show a back arrow where
  the design has an X.
- Side margins on phones are now 16px. The old phone rule never took effect.

## Not tested

I checked the screens on desktop and phone sizes with a simulated wallet and the
mock API. Nothing was sent with a real wallet or real funds, so please try one
real deposit per route before release.
