# Deposit Funds: known differences from Figma (for QA)

Branch `MAV-4155/finalized-near-intents`, compared on 30 December 2026 with the
[Figma flow](https://www.figma.com/design/BUi8cpmqEP2fodbMZw58ko/Equiteez-2.0?node-id=9791-2231&m=dev).

The app differs from Figma on purpose in the places listed in **Part 1** and
**Part 2**. Please don't report those as bugs. Anything that is not listed here
and doesn't match Figma is worth reporting.

- **Part 1**: the app works differently for a reason.
- **Part 2**: designed, but not built yet.
- **Part 3**: just fixed, please check.
- **Part 4**: could not be tested without real wallets and funds.

Two routes behave differently, so check both:

| Route        | When                                                         | "Powered by" |
| ------------ | ------------------------------------------------------------ | ------------ |
| NEAR Intents | Any token except USDT on Arbitrum Sepolia                    | NEAR Intents |
| mBridge      | USDT on Arbitrum Sepolia, sent from a connected wallet (1:1) | mBridge      |

Names, numbers, prices, balances and assets in Figma are examples. The app shows
real ones.

## Part 1. Different on purpose

### Step 1. Connect

| Figma                                | App                                                                       | Why                                                     |
| ------------------------------------ | ------------------------------------------------------------------------- | ------------------------------------------------------- |
| Mavryk wallet is always there        | Without one, a "Connect Mavryk Wallet" note shows and the options are off | The deposit needs an address to arrive at               |
| Fixed list of wallets                | Also Rainbow and Browser Wallet. Phantom only if the browser has it       | The list comes from the wallet library                  |
| No frame for these two screens       | "Get A Wallet" and "Wallet Isn't Installed" exist in the same style       | The user needs a way on without a wallet                |
| QR code with round dots              | Square dots                                                               | The QR library can't draw round ones. It scans the same |
| Wallet list drawn for desktop        | Phones show the wallet library's own window                               | It opens the wallet apps on the phone                   |
| "Change", then close: back to Step 1 | Desktop: back to Step 2, and the token and amount stay                    | The user doesn't lose what they typed                   |

On phones "Change" disconnects the wallet first. Closing the window without
picking one leads to Step 1.

### Step 2. Deposit

| Figma                                 | App                                                                                                                   | Why                                                      |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| Rate shows once a token is picked     | Rate shows after the amount is entered                                                                                | The service gives a price only for an exact amount       |
| Token list without a switch           | "Show all tokens" / "Only tokens with balance" button                                                                 | The list starts with the tokens the wallet holds         |
| Token list always has the same height | In a low window the list is shorter and scrolls. In a very low one (under about 730px) the popup scrolls a little too | The whole list and its button have to stay on the screen |
| Every token has a logo                | Some tokens show a letter (list below)                                                                                | We have no logo files for them                           |
| Price protection on Step 2            | Shows there only if getting a price failed. Otherwise in the review                                                   | It matters when the price is confirmed                   |
| "≈" before the amount                 | No "≈" for USDT on Arbitrum Sepolia                                                                                   | That route is exactly 1:1                                |
| "How It Works" with links             | The names in the text are plain text                                                                                  | The tooltip closes when the pointer leaves the button    |
| Amount "20,000.00"                    | "20000" while typing, "20,000.00" after leaving the field                                                             | Commas would jump while typing                           |

**Tokens and networks that show a letter:** the Aptos network, and long-tail
tokens, for example APT, ZEC, XRP, DOGE, LTC, LINK, UNI, AAVE, SHIB, PEPE,
TRUMP, cbBTC, wstETH, stNEAR, XAUT, USD1, xDAI. A letter for USDT, USDC, ETH,
BTC, SOL, DAI, NEAR, BNB, ARB, OP, AVAX, POL or GNO **is** a bug.

### Send From External Wallet

| Figma                                                | App                                                                                                                                                        | Why                                                                                |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Address shows once coin and network are picked       | Coin and network → amount and refund address → review → "Get Deposit Address" → address                                                                    | The service makes an address only for an exact amount and refund address           |
| No refund address                                    | A refund address field and a checkbox                                                                                                                      | The service needs it. A wrong address would lose the money                         |
| Another coin or network changes the address in place | The dropdowns are next to the address, but another pick opens the form again. With another network the amount stays, the refund address is asked for again | The address belongs to one deposit. A new pick needs a new price and a new address |
| "Minimum deposit", Rate, You get                     | Send exactly, Send within, Rate, You get. Behind "Show Details": You get at least, Refunds go to, Operation ID                                             | The user needs them to pay correctly and to contact support                        |
| No button                                            | "I've Sent The Deposit"                                                                                                                                    | It starts the tracking right away                                                  |
| Shorter warning                                      | Also says to send the exact amount in one transfer                                                                                                         | A different amount is refunded                                                     |

### Review Deposit

| Figma                                      | App                                                                       | Why                                                  |
| ------------------------------------------ | ------------------------------------------------------------------------- | ---------------------------------------------------- |
| Timer starts at 15:00                      | Up to 0:30, then about 10:00 once the deposit is prepared                 | It shows how long the service really holds the price |
| Timer turns red for the last minute        | Red for the last 10 seconds                                               | The first timer is only 30 seconds long              |
| Rate refreshes by itself and restarts      | "Rate expired". The confirm button gets a new price                       | The service allows about 10 price requests a minute  |
| –                                          | If the new price is different, the user checks it before anything is sent | Nobody should confirm an amount they haven't seen    |
| Timer on every route                       | No timer for USDT on Arbitrum Sepolia                                     | That rate is fixed                                   |
| Details                                    | Two more rows, for the fees                                               | Fees moved here from Step 2                          |
| Changing price protection keeps the screen | "Refreshing The Rate…" shows for a moment                                 | Each change needs a new price                        |

### Processing, Complete and the widget

| Figma                                               | App                                                                                                                                                                                           | Why                                                                                |
| --------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| "Signature Received…", then "Sending Your Deposit…" | "Signature Received…" never shows. NEAR Intents: "Preparing Your Deposit…", then "Confirm In Your Wallet…" until it is sent. mBridge: "Confirm In Your Wallet…", then "Sending Your Deposit…" | The wallet signs and sends in one step, so the app can't see the moment in between |
| Stage "Updating your balance…"                      | Doesn't exist. The deposit goes straight to Complete                                                                                                                                          | The money has already arrived at that point                                        |
| Short stage names only                              | If there is a delay, a refund or a problem, a longer message shows instead                                                                                                                    | The user has to know what happened                                                 |
| –                                                   | "1Click delivery", "Sponsored forward" and similar rows with transaction links                                                                                                                | They help support find a deposit                                                   |
| Widget shows every stage name                       | One name per step. The popup can show a more exact name at the same time                                                                                                                      | The widget only knows the step                                                     |
| Widget amount with two decimals                     | All decimals in the widget (≈ 24.99575), two in the popup (≈ 24.99)                                                                                                                           | The widget shows the exact amount                                                  |
| Widget "Deposit Received" stays until it is closed  | It also closes by itself after 5 seconds                                                                                                                                                      | Decided earlier                                                                    |
| Exact amount as soon as the deposit arrives         | Sometimes "≈" stands before the amount for a moment                                                                                                                                           | The bridge can confirm the deposit before the service confirms the exact amount    |
| –                                                   | A running deposit can't be opened again after the popup is closed. Only the widget follows it                                                                                                 | Decided earlier                                                                    |
| "Picked for your deposit"                           | The first three assets that have an image                                                                                                                                                     | There is no recommendation service                                                 |
| Transaction Details: type "Deposit"                 | "Bridge In"                                                                                                                                                                                   | The same window also shows withdrawals ("Bridge Out")                              |

### Look

- Titles look different from Figma: the app uses General Sans, and Figma draws
  Inter if that font isn't installed.
- Popup height can be up to 4px off.
- Phones show a back arrow in places where Figma has an X.
- With seven or more wallets, the "Connect A Wallet" window is taller than in Figma.

## Part 2. Designed, but not built yet

| Not built                                                                     | What it needs                               |
| ----------------------------------------------------------------------------- | ------------------------------------------- |
| Minimum deposit and "Below Minimum" (the service's own error shows)           | The minimum for each token from the service |
| Dollar value next to each token (also reported by QA)                         | Token prices                                |
| Full coin names, token standards, arrival time for each network               | These fields from the service               |
| "Arrival" row on Processing for NEAR Intents (mBridge has it)                 | Saving the time estimate with the deposit   |
| "From Mavryk": Processing, Complete and the widget                            | Detecting incoming Mavryk transfers         |
| Transaction Details: sent amount, wallet, route, one transaction ID per stage | These fields from the activity service      |

## Part 3. Just fixed, please check

| Where                                | Expected now                                                                                                                                                                                                    |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| WalletConnect                        | A QR code shows. It failed with an error before                                                                                                                                                                 |
| Links inside messages                | "Use max", "send from an external wallet" and similar are not underlined. The line shows only under the pointer                                                                                                 |
| Logos                                | The common coins and all networks except Aptos have a logo. USDT and wUSDT are teal. If USDC or a network still shows a letter, refresh the page with Cmd/Ctrl + Shift + R: the browser can keep an old version |
| Token list                           | "Ethereum", not "Ethereum · native"                                                                                                                                                                             |
| Amount above the balance             | The message shows, the rate and "You get" stay, the button says "Not Enough Balance"                                                                                                                            |
| "How It Works"                       | The tooltip points at the info icon and isn't cut off. On phones it stays inside the screen                                                                                                                     |
| "How It Works" and fees              | They say USDT, not USDT0                                                                                                                                                                                        |
| External wallet form                 | The "Network" label is black while the field is still disabled                                                                                                                                                  |
| External wallet, address and QR code | Coin and Network dropdowns stand above the QR code. The same pick keeps the address. Another one opens the form with the new pick                                                                               |
| Review, last 10 seconds              | "Almost out of time. We'll refresh the rate and keep your amount."                                                                                                                                              |
| Processing, first stage              | Connected wallet: "Finding the best rate…". External wallet: "Deposit detected…"                                                                                                                                |
| Wallet addresses                     | Same upper and lower case as in the wallet (0x1234F6A2…)                                                                                                                                                        |
| "Connect A Wallet"                   | The last wallet doesn't touch the bottom edge                                                                                                                                                                   |
| Token list in a low window           | The whole list is inside the popup, and "Show all tokens" is visible without scrolling the list                                                                                                                 |
| Popup shadow                         | 30px down, 80px blur, 25% black                                                                                                                                                                                 |
| Popup header                         | Back and Close have 6px corners (visible with keyboard focus) and are 12px from the title                                                                                                                       |
| Titles of the status screens         | "Deposit Submitted", "Processing Your Deposit", "Deposit Complete" and "Deposit Needs Attention": weight 600, no letter spacing. Other titles stay 500 with 0.2px                                               |
| Widget after a deposit arrives       | Always "4,999.95 wUSDT is in your Equiteez wallet.", on both routes. It could say "wUSDT is ready." before                                                                                                      |
| Amounts in the widget                | With thousands separators on both routes: "5,000 wUSDT"                                                                                                                                                         |

## Part 4. Not tested with real wallets

Everything above was checked with a simulated wallet and test data. Please try:

1. WalletConnect: scan the QR code with a real phone and connect. Also try
   Rainbow and Trust Wallet, which use the same connection.
2. One real deposit on each route: NEAR Intents from a connected wallet, NEAR
   Intents from an external wallet, and USDT on Arbitrum Sepolia.
3. Rejecting the request in the wallet, and letting the review timer run out.
4. On a phone, starting a new deposit while another is running. The card of the
   running deposit sits on top of the popup and can cover the main button.
   Figma doesn't show this case, so it needs a design decision.
