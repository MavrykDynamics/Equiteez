## 0. What it is

A 1Click transfer passes six stages: quote, deposit, swap at 1Click, delivery to the forwarder, the sponsored call into the bridge, and the mint on Mavryk. Today the app learns about them only by polling `GET /v1/operations/{id}`, and only while its tab is visible.

Two things are new:

1. **Four fields on every operation response** (REST, backend 0.1.5): `issue`, `fundsLocation`, `stages` and `refund.scope`. They say what went wrong, at which stage, what the user can do, where the funds were last shown to be and how long each stage took.
2. **One WebSocket event**, `INTENT_OPERATION_UPDATED`, on the personal `wallet` channel of the notifier. It arrives when an operation changes what a client sees.

The one rule that shapes everything below:

> **The event is a hint to read the operation again. It is never a state to act on.** `GET /v1/operations/{id}` stays the only source of truth, and the poll stays.

The payload carries a status summary and nothing a reader could act on: no deposit address, no memo, no refund address, no amount, no capability.

## 1. The frame

Nothing to subscribe to. The event is personal: the notifier addresses it to the wallet named in `payload.recipient`, and the wallet in the socket's JWT is the subscription.

```json
{
  "type": "event",
  "event_id": "5f0c…64 hex characters",
  "event_type": "INTENT_OPERATION_UPDATED",
  "kind": null,
  "occurred_at": "2026-12-14T10:03:00.000Z",
  "channel": "wallet",
  "payload": {
    "operationId": "019a51a9-7b71-7000-8000-000000000001",
    "sequence": "42",
    "recipient": "mv1…",
    "phase": "DELIVERY_VERIFIED",
    "attention": "NONE",
    "closure": "OPEN",
    "issue": {
      "stage": "FORWARDING",
      "code": "FORWARDING_DELAYED",
      "userAction": "WAIT"
    },
    "fundsLocation": "AT_FORWARDER",
    "settlementStatus": "NOT_TRACKED",
    "updatedAt": "2026-12-14T10:02:58.512Z"
  }
}
```

| Field                      | What it is                                                                                                                                                                                                                  |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `event_id`                 | SHA-256 of the event type, the operation id, the sequence and the published state. A repeat of the same event has the same id; the socket-level dedup the app already has drops it.                                         |
| `kind`                     | Always `null`: the notification inbox stores no row for a 1Click transfer. On a frame from a notifier replica on older code the key is absent; treat both the same here.                                                    |
| `occurred_at`              | When the change was recorded, or when the publisher found a change no transition announced (a delay, a confirmed mint).                                                                                                     |
| `payload.operationId`      | The operation, a UUID. The join key to the app's local `IntentRecord.operationId`.                                                                                                                                          |
| `payload.sequence`         | A decimal string. It tells a repeat from a new event. **It does not order frames by freshness**: the payload is always the state at publication, so a lower sequence can carry a newer state. Do not sort or discard by it. |
| `payload.recipient`        | The Mavryk address the transfer mints to. It is how the frame was routed to this socket.                                                                                                                                    |
| `payload.phase`            | Section 5.1.                                                                                                                                                                                                                |
| `payload.attention`        | Section 5.2.                                                                                                                                                                                                                |
| `payload.closure`          | Section 5.3.                                                                                                                                                                                                                |
| `payload.issue`            | `null`, or `{ stage, code, userAction }`: section 6. The REST field has a fourth key, `since`; the event does not carry it.                                                                                                 |
| `payload.fundsLocation`    | Section 5.5.                                                                                                                                                                                                                |
| `payload.settlementStatus` | Section 5.4. The same value as `settlement.status` in REST.                                                                                                                                                                 |
| `payload.updatedAt`        | The operation's `updatedAt` at publication.                                                                                                                                                                                 |

The notifier forwards exactly these ten payload fields (a server-side allow-list); a field the backend adds later does not arrive until the notifier lists it. Ignore unknown fields.

Three delivery facts to design around:

- **Not every step produces a frame.** The backend publishes one event for several changes that were waiting together, and none for a change that came back before it was read. On top of that the notifier coalesces _plain progress_ per operation in a 500 ms window and keeps only the latest: a frame with `closure: OPEN`, `attention: NONE`, `issue: null` and a mint that is not confirmed. Everything a user has to see at once always arrives: a closure, any attention flag, any issue, a confirmed mint. Never build a state machine that expects to see every phase.
- **At least once, no replay.** A frame can repeat (same `event_id`). A frame sent while the socket was down is gone. After every reconnect, read the open operations once.
- **Some changes are never announced.** A change of an operation that is already closed, already confirmed or older than one day since its last stage began, and that writes no transition, reaches the app only with its next read. Example: a refund 1Click reports after the operation closed. That is one reason the poll stays.

## 2. What to do on a frame

```
frame arrives (already deduplicated by event_id at the socket)
  └─ event_type == INTENT_OPERATION_UPDATED ?
       └─ find the local IntentRecord with operationId == payload.operationId
            ├─ none → ignore silently
            └─ found → read the operation now: refreshIntent(record.localId)
                         └─ GET /v1/operations/{id} with the record's capability
                              └─ render from the REST response (section 4)
```

Rules that are easy to get wrong:

- **Ignore a frame for an operation the app does not hold.** This is normal, not an error:
  - the recipient need not be the wallet that created the operation (someone else can send to this address);
  - the user may have created it on another device or browser, and the capability lives only in the `localStorage` of that one;
  - the event bus is shared for now, so a production socket can receive a frame for an operation of another backend environment. The local store is scoped by `INTENTS_ENV`, which is exactly the filter needed.
- **Never render from the payload alone.** The payload has no amounts and no addresses, and by the time it arrives the operation may have moved on. It is good for one thing besides the trigger: choosing the copy of a toast when the read that follows fails (section 7).
- **Do not create, fund or retry anything on a frame.** It only starts a read.
- **Do not refetch the notification inbox on this frame.** `NotificationsDataNotifierListener` calls `refetchNotifications()` on every `wallet` frame today. A 1Click transfer has no inbox row (`kind` is `null`), so with a live transfer that is one wasted inbox request per status change. Skip frames whose `event_type` is `INTENT_OPERATION_UPDATED` there.
- **Keep the poll.** With a live socket the event makes the UI react within a second or two instead of up to `retryAfterMs` (5 s). Without it nothing breaks. Do not lengthen the poll interval because the socket is up: the socket can die silently, and unannounced changes exist.

## 3. Where it goes in the app

All of it fits into what `MAV-4112/near-intents` already has.

1. **Constant.** Add to `NotifierWalletEvent` in `app/providers/NotificationsProvider/notifications.const.ts`:

   ```tsx
   IntentOperationUpdated = "INTENT_OPERATION_UPDATED",
   ```

2. **Payload schema.** A small zod object next to the other intent schemas. Only `operationId` is needed to act; parse the rest leniently, with the same `withUnknown` helper the operation schema uses, so a value added later never throws:

   ```tsx
   export const intentOperationEventSchema = z.object({
     operationId: z.string().uuid(),
     sequence: z.string().optional(),
     phase: intentPhaseSchema.optional(),
     attention: intentAttentionSchema.optional(),
     closure: intentClosureSchema.optional(),
     issue: intentIssueSummarySchema.nullable().optional(),
     fundsLocation: intentFundsLocationSchema.optional(),
     settlementStatus: intentSettlementStatusSchema.optional(),
     updatedAt: z.string().optional(),
   });
   ```

   A payload that fails to parse is ignored without a console error.

3. **Listener.** A component that renders `null`, for example `IntentOperationsNotifierListener`:

   ```tsx
   export const IntentOperationsNotifierListener = () => {
     const { intents, refreshIntent } = useTransactionsContext();
     const intentsRef = useRef(intents);
     intentsRef.current = intents;

     const handle = useCallback<NotifierChannelHandler>(
       (frame) => {
         const parsed = intentOperationEventSchema.safeParse(frame.payload);
         if (!parsed.success) return;
         const record = intentsRef.current.find(
           (item) => item.operationId === parsed.data.operationId
         );
         if (record) refreshIntent(record.localId);
       },
       [refreshIntent]
     );

     useNotifierEvent(
       NotifierChannel.Wallet,
       NotifierWalletEvent.IntentOperationUpdated,
       handle
     );
     return null;
   };
   ```

   **Mount it inside `TransactionsProvider`, not in `NotificationsProviderListeners`.** In `root.tsx` the existing listeners are rendered above `TransactionsProvider`, so they cannot reach the intent store. The new one needs both contexts, and `TransactionsProvider` is a child of `NotificationsProvider`, so anywhere under it works.

4. **The read.** `refreshIntent(localId)` already exists (`IntentOperationsTracker.refresh`): it sets the operation's next poll to now. It keeps one request in flight per operation, honours `Retry-After` and feeds the result through `store.applyBackend`, so the rest of the UI updates as after any poll. Two details of the tracker to check while wiring:
   - **A record the tracker stopped polling.** `refresh` only touches records that are still trackable (`isIntentTrackable`). A frame for a known operation the tracker gave up on, for example one past its late-deposit window, would be dropped. Read such an operation once on a frame instead of ignoring it; a frame proves the backend still sees it change.
   - **A hidden tab.** The tracker is stopped while the tab is hidden and restarts with every schedule at zero when it becomes visible, so a frame received in the background needs no handling of its own: the operation is read on return.
5. **After a reconnect.** On every `auth_ok` after the first, call `refreshIntent()` with no argument once. Frames sent during the gap are not replayed.
6. **Messages.** Copy belongs to `helpers/messages`, keyed on `issue.code` with a fallback on `issue.userAction` (section 6). It is the same table the transfer screen and the transaction widget use, so a toast and the screen read alike.

Multi-tab: every tab has its own socket and its own tracker, so one event causes one read per tab. That is the accepted behaviour for the other personal events too, and the backend's rate limit absorbs it.

## 4. The REST fields the read returns

All four are new in backend 0.1.5 and must be **optional** in `app/lib/apis/intents/intents.schema.ts`: production answers without them until it is upgraded, and the app must keep working either way.

```json
{
  "phase": "DELIVERY_VERIFIED",
  "attention": "NONE",
  "closure": "OPEN",
  "issue": {
    "stage": "FORWARDING",
    "code": "FORWARDING_DELAYED",
    "userAction": "WAIT",
    "since": "2026-12-14T10:16:00.000Z"
  },
  "fundsLocation": "AT_FORWARDER",
  "stages": [
    {
      "stage": "QUOTE",
      "state": "DONE",
      "enteredAt": "2026-12-14T10:00:00.000Z",
      "completedAt": "2026-12-14T10:00:04.000Z"
    },
    {
      "stage": "DEPOSIT",
      "state": "DONE",
      "enteredAt": "2026-12-14T10:00:04.000Z",
      "completedAt": "2026-12-14T10:01:30.000Z"
    },
    {
      "stage": "SWAP",
      "state": "DONE",
      "enteredAt": "2026-12-14T10:01:30.000Z",
      "completedAt": "2026-12-14T10:02:10.000Z"
    },
    {
      "stage": "DELIVERY",
      "state": "DONE",
      "enteredAt": "2026-12-14T10:02:10.000Z",
      "completedAt": "2026-12-14T10:06:00.000Z"
    },
    {
      "stage": "FORWARDING",
      "state": "ACTIVE",
      "enteredAt": "2026-12-14T10:06:00.000Z",
      "completedAt": null
    },
    {
      "stage": "MINT",
      "state": "PENDING",
      "enteredAt": null,
      "completedAt": null
    }
  ],
  "refund": null
}
```

| Field           | Shape                                               | Use                                                                                                                      |
| --------------- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `issue`         | `null` or `{ stage, code, userAction, since }`      | The one problem that matters most now. `since` is an ISO time or `null` when the service has no record of when it began. |
| `fundsLocation` | one of seven values, section 5.5                    | The wording about where the money is.                                                                                    |
| `stages`        | always six entries, in order                        | The stepper. `state` is `PENDING`, `ACTIVE` or `DONE`; `enteredAt` and `completedAt` are ISO times or `null`.            |
| `refund.scope`  | `FULL` or `EXCESS`, on the existing `refund` object | `FULL`: the swap itself was refunded. `EXCESS`: a refund beside a swap that goes on, as after an overpayment.            |

How the stepper reads `stages`:

- The phases `DELIVERY_VERIFIED` and `FORWARDING` are both the `FORWARDING` stage. The phase `WRAPPED` is the `MINT` stage, and that stage is `DONE` only with `settlement.status: CONFIRMED`.
- A time can be `null` for a stage that is `ACTIVE` or `DONE`: an operation older than the backend's journal dates only the stage it was found in. Render the step without a duration; never substitute a time.
- A stage the operation skipped takes the time of the phase that passed it.
- When `issue` is not `null`, mark the step named by `issue.stage`: as waiting for `WAIT`, as failed for the other three actions.

**One thing in the app to change with this.** `isIntentClosed` treats any `refund !== null` as the end of the operation. With `refund.scope: "EXCESS"` the swap goes on and the transfer still arrives; closing the record there stops the poll and hides a transfer that completes. Close on a refund only when `scope` is `FULL` (or absent, for a backend before 0.1.5).

**Unknown values.** The app's schema turns an unknown enum value into `UNKNOWN`, and for the existing fields an `UNKNOWN` blocks the screen. The new fields must not behave that way: an unknown `issue.code` falls back to the `userAction` copy plus the operation ID, an unknown `userAction` to a neutral "Check the transfer status" line, an unknown `fundsLocation` to no funds line at all. None of them may block funding or hide the operation.

## 5. Every status the app can receive

The event payload and the REST response use the same closed lists. A frame is one combination of the six fields below.

### 5.1. `phase` — where the transfer is

| `phase`              | Stage in the stepper | Meaning                                                                                                  |
| -------------------- | -------------------- | -------------------------------------------------------------------------------------------------------- |
| `PREPARING_QUOTE`    | `QUOTE`              | The operation is saved; the executable quote is being requested. No deposit address exists yet.          |
| `AWAITING_DEPOSIT`   | `DEPOSIT`            | Funding instructions are published. The user sends the exact amount to the deposit address.              |
| `SWAP_IN_PROGRESS`   | `SWAP`               | 1Click reports the deposit and is swapping. This rests on 1Click's report.                               |
| `VERIFYING_DELIVERY` | `DELIVERY`           | The swap is reported done; the backend looks for the settlement token at the forwarder on the chain.     |
| `DELIVERY_VERIFIED`  | `FORWARDING`         | The delivery is proven on the chain with finality. The sponsored call into the bridge has not begun yet. |
| `FORWARDING`         | `FORWARDING`         | The sponsored call into the bridge is in progress.                                                       |
| `WRAPPED`            | `MINT`               | The bridge accepted the tokens on the EVM side. **Not** proof of arrival on Mavryk.                      |

There is no "completed" phase. The transfer is complete when `settlementStatus` is `CONFIRMED`.

### 5.2. `attention` — why an operation is waiting

| `attention`               | Meaning                                                                 | Typical `issue.code`                                                             |
| ------------------------- | ----------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `NONE`                    | Nothing recorded. A delay read off the clock can still give an `issue`. | none, `FORWARDING_DELAYED`, `MINT_DELAYED`, `FUNDING_EXPIRED`, a closure reason  |
| `RETRYING`                | A temporary dependency failure; the backend retries.                    | `QUOTE_RETRYING`, `CHAIN_CHECK_RETRYING`                                         |
| `PROVIDER_UNAVAILABLE`    | 1Click does not answer now.                                             | `PROVIDER_UNAVAILABLE`                                                           |
| `SETTLEMENT_TOKEN_PAUSED` | The settlement token is paused or its catalog entry is not offered now. | `FUNDING_PAUSED`                                                                 |
| `SOURCE_PAUSED`           | The source asset or its network is paused, or the catalog is stale.     | `FUNDING_PAUSED`                                                                 |
| `DEPOSIT_INCOMPLETE`      | 1Click received less than the exact amount.                             | `DEPOSIT_INCOMPLETE`                                                             |
| `REFUND_PENDING`          | 1Click reports a refund.                                                | `REFUND_REPORTED`                                                                |
| `MANUAL_REVIEW`           | An operator has to look. Never ask the user to pay again.               | one of the `…_UNDER_REVIEW` codes, `PROVIDER_FAILED`, `PROVIDER_REPORT_REJECTED` |
| `RECONCILE_REQUIRED`      | Evidence conflicts; an operator has to look.                            | the same                                                                         |

Render from `issue`, not from `attention`: `issue` names the cause behind it, and the two delays raise no `attention` at all. Keep reading `attention` only for a backend before 0.1.5.

### 5.3. `closure`

| `closure`        | Meaning                                                                                                                                              |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `OPEN`           | The operation lives.                                                                                                                                 |
| `QUOTE_REJECTED` | It ended before any deposit address was published. It never changes again and nothing was deposited through it. `issue.code` says why (section 6.1). |

### 5.4. `settlementStatus` — the mint on Mavryk

| `settlementStatus`   | Meaning                                                                                                                                        |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `NOT_TRACKED`        | No wrap of this operation has mint tracking yet. The normal value before `WRAPPED`. It does not prove that no mint happened.                   |
| `PENDING`            | The bridge event is proven and the mint is being watched.                                                                                      |
| `CONFIRMED`          | The mint is confirmed on Mavryk with the expected token and amount. **The only success state**, and the only one that earns the success toast. |
| `RECONCILE_REQUIRED` | The mint evidence conflicts; an operator has to look. Not a statement that the funds are lost.                                                 |

### 5.5. `fundsLocation` — where the funds were last shown to be

Not a promise of where they are now.

| `fundsLocation`   | Based on                                                                                 | Wording hint                                                                             |
| ----------------- | ---------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `NOT_OBSERVED`    | No deposit was seen through this operation. Also the value of every closed operation.    | "No deposit received"                                                                    |
| `WITH_PROVIDER`   | 1Click reports the deposit; no delivery is proven. A report, not chain proof.            | "Deposit received, swapping"                                                             |
| `REFUND_REPORTED` | 1Click reports the swap refunded, or failed with a refunded amount. A report.            | "The swap provider reports a refund to your address"                                     |
| `AT_FORWARDER`    | The delivery is proven on the chain and is not fully in the bridge yet.                  | "Swapped, entering the bridge"                                                           |
| `IN_BRIDGE`       | The bridge event is proven; the mint is not confirmed.                                   | "In the bridge, minting on Mavryk"                                                       |
| `ON_MAVRYK`       | The mint is confirmed.                                                                   | "Arrived"                                                                                |
| `UNDER_REVIEW`    | An operator has to look. No place is claimed, and that does not mean the funds are lost. | "Being checked by our team" with the operation ID. Promise neither a place nor a refund. |

### 5.6. `issue.stage` and `issue.userAction`

`stage`: `QUOTE`, `DEPOSIT`, `SWAP`, `DELIVERY`, `FORWARDING`, `MINT`.

| `userAction`      | What the user can do                                                               | UI                                                                               |
| ----------------- | ---------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `WAIT`            | Nothing; it resolves by itself.                                                    | Info tone, keep the progress view, no button.                                    |
| `NEW_TRANSFER`    | Start again. The service saw no deposit through this operation.                    | Warning tone, a "Start a new transfer" action that goes back to the preview.     |
| `CHECK_REFUND`    | Look at the refund address on the source network.                                  | Warning tone, show the refund address and amount from `refund` in the REST read. |
| `CONTACT_SUPPORT` | An operator has to look. **Never offer a second payment or a silent replacement.** | Error tone, the operation ID with a copy button, a support link.                 |

### 5.7. What a normal transfer looks like on the wire

An illustration, not a contract: steps can be merged or skipped (section 1).

| #   | `phase`              | `attention` | `issue` | `fundsLocation` | `settlementStatus`        | Arrives             |
| --- | -------------------- | ----------- | ------- | --------------- | ------------------------- | ------------------- |
| 1   | `AWAITING_DEPOSIT`   | `NONE`      | `null`  | `NOT_OBSERVED`  | `NOT_TRACKED`             | maybe (coalescible) |
| 2   | `SWAP_IN_PROGRESS`   | `NONE`      | `null`  | `WITH_PROVIDER` | `NOT_TRACKED`             | maybe               |
| 3   | `VERIFYING_DELIVERY` | `NONE`      | `null`  | `WITH_PROVIDER` | `NOT_TRACKED`             | maybe               |
| 4   | `DELIVERY_VERIFIED`  | `NONE`      | `null`  | `AT_FORWARDER`  | `NOT_TRACKED`             | maybe               |
| 5   | `FORWARDING`         | `NONE`      | `null`  | `AT_FORWARDER`  | `NOT_TRACKED`             | maybe               |
| 6   | `WRAPPED`            | `NONE`      | `null`  | `IN_BRIDGE`     | `NOT_TRACKED` → `PENDING` | maybe               |
| 7   | `WRAPPED`            | `NONE`      | `null`  | `ON_MAVRYK`     | `CONFIRMED`               | **always**          |

For a sense of time: in a measured mainnet run (9 December 2026, USDC from Base) the swap took 33 s, the way from the swap to the bridge event about 20 minutes, most of it waiting for chain finality in step 3, and the mint about 3 minutes; 23 minutes in all. A transfer of that shape reports no delay: the two delay codes count from the start of their own stage.

## 6. Every error, stage by stage

`issue.code` is a closed public list of 22 values. It never is an internal cause, and one code can cover several of them: why a sponsored call waits (gas price, sponsor balance, budget) is deliberately never told apart. Both the event and the REST read carry the same code.

`issue` is `null` once the mint is confirmed, whatever `attention` says.

### 6.1. Stage `QUOTE`

| `code`                         | `userAction`      | Closed? | What happened                                                                                           | What to show / do                                                       |
| ------------------------------ | ----------------- | ------- | ------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `QUOTE_BELOW_ACCEPTED_MINIMUM` | `NEW_TRANSFER`    | yes     | The executable quote guarantees less than the minimum the user accepted: the price moved.               | Preview again, show the new minimum, create a new operation.            |
| `QUOTE_BELOW_BRIDGE_MINIMUM`   | `NEW_TRANSFER`    | yes     | The executable quote guarantees less than the bridge can wrap.                                          | Preview again; ask for a larger amount.                                 |
| `SOURCE_ASSET_CHANGED`         | `NEW_TRANSFER`    | yes     | The source asset now has another network, decimals or contract than when it was admitted.               | Refresh metadata, then a new operation.                                 |
| `SETTLEMENT_ASSET_CHANGED`     | `NEW_TRANSFER`    | yes     | The settlement token's own 1Click asset changed.                                                        | Refresh metadata; the token is no longer offered. Do not retry with it. |
| `QUOTE_PREPARATION_EXPIRED`    | `NEW_TRANSFER`    | yes     | No quote could be published in time (a provider outage, a long pause).                                  | Start again from a preview.                                             |
| `QUOTE_UNDER_REVIEW`           | `CONTACT_SUPPORT` | usually | The operation closed, or stopped while the quote was prepared, for a reason an operator has to look at. | Support message with the operation ID. No silent replacement.           |
| `QUOTE_RETRYING`               | `WAIT`            | no      | A temporary failure while the quote is prepared.                                                        | Keep the "preparing" state.                                             |
| `FUNDING_PAUSED`               | `WAIT`            | no      | The settlement token, the source asset or its network is paused, or the catalog is stale.               | "Deposits are paused." No deposit address is issued.                    |
| `PROVIDER_UNAVAILABLE`         | `WAIT`            | no      | 1Click does not answer now.                                                                             | Keep waiting.                                                           |

"Closed" means `closure: QUOTE_REJECTED`: nothing was published, nothing was deposited, the operation never changes again and `fundsLocation` is `NOT_OBSERVED`.

### 6.2. Stage `DEPOSIT`

| `code`                 | `userAction`      | What happened                                                                              | What to show / do                                                                                                                                                                                                                                                              |
| ---------------------- | ----------------- | ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `FUNDING_PAUSED`       | `WAIT`            | A pause after instructions were published and before a deposit was seen.                   | Hide the pay action; "Do not send now."                                                                                                                                                                                                                                        |
| `FUNDING_EXPIRED`      | `NEW_TRANSFER`    | The funding window closed and no deposit was reported.                                     | "Do not send now", offer a new transfer. **Exception:** the service cannot see a deposit the wallet has sent and 1Click has not reported yet. If the app knows a deposit was sent (`fundingState` is `broadcast`, `confirmed`, `unknown` or `external`), keep polling instead. |
| `DEPOSIT_INCOMPLETE`   | `WAIT`            | 1Click received less than the exact amount and refunds at the deadline.                    | "Less than the exact amount arrived; it is refunded at the deadline. **Do not top up.**"                                                                                                                                                                                       |
| `PROVIDER_UNAVAILABLE` | `WAIT`            | 1Click does not answer now.                                                                | Keep waiting; the deposit address stays valid until `fundingExpiresAt`.                                                                                                                                                                                                        |
| `SWAP_UNDER_REVIEW`    | `CONTACT_SUPPORT` | Under review for a cause none of the other codes names, found while a deposit was awaited. | Support message with the operation ID. Hide the pay action.                                                                                                                                                                                                                    |

### 6.3. Stage `SWAP`

| `code`                     | `userAction`      | What happened                                                                                    | What to show / do                                                                                                          |
| -------------------------- | ----------------- | ------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| `PROVIDER_UNAVAILABLE`     | `WAIT`            | 1Click does not answer now.                                                                      | Keep the swap step active.                                                                                                 |
| `REFUND_REPORTED`          | `CHECK_REFUND`    | 1Click reports the swap itself refunded to the refund address, or failed with a refunded amount. | Show `refund.amount`, `refund.asset`, `refund.recipient`. It is a report, not a verified transfer: "reported as refunded". |
| `PROVIDER_FAILED`          | `CONTACT_SUPPORT` | 1Click reports the swap failed, with no refund.                                                  | Support message. **Not** "your funds were refunded".                                                                       |
| `PROVIDER_REPORT_REJECTED` | `CONTACT_SUPPORT` | A report of 1Click contradicts the signed quote or an earlier report.                            | Support message.                                                                                                           |
| `SWAP_UNDER_REVIEW`        | `CONTACT_SUPPORT` | Under review for a cause none of the codes above names.                                          | Support message.                                                                                                           |

A refund with `refund.scope: "EXCESS"` raises **no** issue: the swap goes on. Show it as a note ("an excess of X was refunded") beside a transfer that is still in progress.

### 6.4. Stage `DELIVERY`

| `code`                  | `userAction`      | What happened                                                                                  | What to show / do     |
| ----------------------- | ----------------- | ---------------------------------------------------------------------------------------------- | --------------------- |
| `CHAIN_CHECK_RETRYING`  | `WAIT`            | Reading the settlement chain fails for now; it retries. Reported only after a deposit is seen. | Keep the step active. |
| `DELIVERY_UNDER_REVIEW` | `CONTACT_SUPPORT` | The delivery cannot be credited to this operation alone, or differs from what was expected.    | Support message.      |
| `CUSTODY_UNDER_REVIEW`  | `CONTACT_SUPPORT` | The forwarder's ledger or the chain evidence is in question.                                   | Support message.      |

### 6.5. Stage `FORWARDING`

| `code`                    | `userAction`      | What happened                                                                                    | What to show / do                                                                       |
| ------------------------- | ----------------- | ------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------- |
| `CHAIN_CHECK_RETRYING`    | `WAIT`            | As above, after the delivery was proven.                                                         | Keep the step active.                                                                   |
| `FORWARDING_DELAYED`      | `WAIT`            | The delivery is proven, and entering the bridge takes longer than usual (10 minutes by default). | "Taking longer than usual. Your funds are safe at the bridge forwarder; nothing to do." |
| `FORWARDING_UNDER_REVIEW` | `CONTACT_SUPPORT` | The bridge call failed, or its outcome is unknown.                                               | Support message.                                                                        |

### 6.6. Stage `MINT`

| `code`              | `userAction`      | What happened                                                                                           | What to show / do                                 |
| ------------------- | ----------------- | ------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| `MINT_DELAYED`      | `WAIT`            | The bridge accepted the tokens, and the mint on Mavryk takes longer than usual (15 minutes by default). | "In the bridge; minting takes longer than usual." |
| `MINT_UNDER_REVIEW` | `CONTACT_SUPPORT` | The mint evidence conflicts.                                                                            | Support message.                                  |

### 6.7. The same list by code

| `code`                         | Stages                     | `userAction`      |
| ------------------------------ | -------------------------- | ----------------- |
| `QUOTE_BELOW_ACCEPTED_MINIMUM` | `QUOTE`                    | `NEW_TRANSFER`    |
| `QUOTE_BELOW_BRIDGE_MINIMUM`   | `QUOTE`                    | `NEW_TRANSFER`    |
| `SOURCE_ASSET_CHANGED`         | `QUOTE`                    | `NEW_TRANSFER`    |
| `SETTLEMENT_ASSET_CHANGED`     | `QUOTE`                    | `NEW_TRANSFER`    |
| `QUOTE_PREPARATION_EXPIRED`    | `QUOTE`                    | `NEW_TRANSFER`    |
| `QUOTE_UNDER_REVIEW`           | `QUOTE`                    | `CONTACT_SUPPORT` |
| `QUOTE_RETRYING`               | `QUOTE`                    | `WAIT`            |
| `FUNDING_PAUSED`               | `QUOTE`, `DEPOSIT`         | `WAIT`            |
| `FUNDING_EXPIRED`              | `DEPOSIT`                  | `NEW_TRANSFER`    |
| `DEPOSIT_INCOMPLETE`           | `DEPOSIT`                  | `WAIT`            |
| `PROVIDER_UNAVAILABLE`         | `QUOTE`, `DEPOSIT`, `SWAP` | `WAIT`            |
| `PROVIDER_FAILED`              | `SWAP`                     | `CONTACT_SUPPORT` |
| `PROVIDER_REPORT_REJECTED`     | `SWAP`                     | `CONTACT_SUPPORT` |
| `SWAP_UNDER_REVIEW`            | `DEPOSIT`, `SWAP`          | `CONTACT_SUPPORT` |
| `REFUND_REPORTED`              | `SWAP`                     | `CHECK_REFUND`    |
| `CHAIN_CHECK_RETRYING`         | `DELIVERY`, `FORWARDING`   | `WAIT`            |
| `DELIVERY_UNDER_REVIEW`        | `DELIVERY`                 | `CONTACT_SUPPORT` |
| `CUSTODY_UNDER_REVIEW`         | `DELIVERY`                 | `CONTACT_SUPPORT` |
| `FORWARDING_DELAYED`           | `FORWARDING`               | `WAIT`            |
| `FORWARDING_UNDER_REVIEW`      | `FORWARDING`               | `CONTACT_SUPPORT` |
| `MINT_DELAYED`                 | `MINT`                     | `WAIT`            |
| `MINT_UNDER_REVIEW`            | `MINT`                     | `CONTACT_SUPPORT` |

The pair (code → `userAction`) is fixed today, but read `userAction` from the response instead of deriving it from the code.

### 6.8. Errors that never arrive over the socket

Before an operation exists there is nothing to publish, so the failures of the preview and of the create call come only as HTTP errors, in the envelope `{ "error": { "code", "message", "requestId" } }`. The app handles these already; they are listed so the picture is complete.

| Step            | HTTP | Codes                                                                                                                                                                                            | Behaviour                                                                  |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------- |
| Preview, create | 400  | `VALIDATION_ERROR`                                                                                                                                                                               | Correct the input, including an invalid refund address.                    |
| Preview, create | 409  | `SOURCE_ASSET_UNAVAILABLE`, `SETTLEMENT_TOKEN_UNAVAILABLE`, `SETTLEMENT_ASSET_UNAVAILABLE`, `ADMISSION_CHANGED`                                                                                  | Refresh metadata.                                                          |
| Preview         | 409  | `DIRECT_WRAP_UNSUPPORTED`                                                                                                                                                                        | The source asset is the settlement token itself.                           |
| Preview         | 409  | `AMOUNT_TOO_LOW`, `AMOUNT_TOO_HIGH`, `PROVIDER_REJECTED`, `PREVIEW_BELOW_MINIMUM`                                                                                                                | Ask for another amount.                                                    |
| Create          | 409  | `IDEMPOTENCY_CONFLICT`                                                                                                                                                                           | The idempotency key was used with another body.                            |
| Preview, create | 429  | `RATE_LIMITED`, `PREVIEW_BUSY`, `ADMISSION_CAPACITY_EXCEEDED`                                                                                                                                    | Honour `Retry-After`.                                                      |
| Preview, create | 503  | `CATALOG_STALE`, `METADATA_DISABLED`, `QUOTE_PREVIEW_DISABLED`, `METADATA_UNAVAILABLE`, `PROVIDER_UNAVAILABLE`, `PROVIDER_AUTH_UNAVAILABLE`, `INVALID_QUOTE`, `PREVIEW_EXPIRED`, `RECOVERY_MODE` | Back off; do not ask the user to fund.                                     |
| Read            | 404  | `NOT_FOUND`, `OPERATION_NOT_FOUND`                                                                                                                                                               | Wrong or missing capability; the tracker's existing `access: "lost"` path. |

Note that `PROVIDER_UNAVAILABLE` exists both as an HTTP error code (a preview that failed) and as an `issue.code` (an operation that waits). They are different fields; do not share one handler.

The socket's own errors (`unauthorized`, `bad_frame`, `bad_channel`, `forbidden`, close codes `4001`–`4003`) are transport errors of the notifier, handled by `useNotifierSocket`, and say nothing about a transfer.

## 7. Toasts

The transfer screen and the transaction widget render from the REST read. A toast is for the user who is on another page. Suggested, one per operation and state:

| Trigger (after the read)                                                                           | Tone      | Copy                                                             |
| -------------------------------------------------------------------------------------------------- | --------- | ---------------------------------------------------------------- |
| `settlement.status` became `CONFIRMED`                                                             | `success` | "Deposit arrived: {amount} {symbol}"                             |
| `issue.userAction` became `CONTACT_SUPPORT`                                                        | `warning` | "Your transfer needs a check by our team" + open the transfer    |
| `issue.code` became `REFUND_REPORTED`                                                              | `warning` | "The swap was refunded to your refund address"                   |
| `issue.code` became `DEPOSIT_INCOMPLETE`                                                           | `warning` | "Less than the exact amount arrived; it will be refunded"        |
| `issue.code` became `FUNDING_EXPIRED` or a closure reason                                          | `info`    | "The deposit window closed" / "The quote could not be confirmed" |
| `issue.code` became `FORWARDING_DELAYED` or `MINT_DELAYED`                                         | `info`    | "Your transfer is taking longer than usual"                      |
| Plain progress, `QUOTE_RETRYING`, `CHAIN_CHECK_RETRYING`, `PROVIDER_UNAVAILABLE`, `FUNDING_PAUSED` | none      | The widget shows it; a toast per step is noise.                  |

- Emit the toast from the **change between two REST reads**, not from the frame. That gives the same toast whether the change was learned by push or by poll, and it survives a missed frame. The record's existing `announced` flag is the place to remember that the success was shown.
- If the read after a frame fails (network, 429), the payload's `issue.userAction` and `settlementStatus` are enough to pick the row of the table above, without the amount. Show it once, and still read the operation when the request succeeds.
- Amounts come from the REST read and the local record (`destination.decimals`), formatted with BigInt. The frame has none.

## 8. Resilience rules

1. **REST is the truth.** Every decision (show instructions, allow funding, close the record, show success) is made on a REST read, as today.
2. **A frame can be missing.** Coalescing, a restart of a notifier replica, a slow consumer, a closed socket, an unannounced change. The poll covers all of them.
3. **A frame can repeat.** Dedup by `event_id` at the socket (already there). A repeat that slips through only causes one more read.
4. **A frame can be stale or out of order.** Never compare `sequence` or `updatedAt` between frames to decide which state is newer; read the operation.
5. **A frame can be for somebody else's operation.** Ignore what the store does not hold, silently.
6. **Unknown values never block.** A new `issue.code`, `fundsLocation` or payload field is rendered by its fallback or ignored.
7. **No secret in the logs.** The frame carries none, but the read uses the capability: never log it, as today.

## 9. Acceptance criteria

**[unit]** — with the fake socket and the mock intents API; **[staging]** — against a deployed backend and notifier, with the backend team.

- [ ] [unit] A frame for a held operation triggers exactly one `GET /v1/operations/{id}` for that operation, at once, and the store receives the result.
- [ ] [unit] A frame for an unknown `operationId`, a payload without `operationId` and a payload with unknown fields or enum values cause no request, no toast and no console error.
- [ ] [unit] A repeated `event_id` causes no second read.
- [ ] [unit] A frame for a held operation the tracker no longer polls still causes one read.
- [ ] [unit] `NotificationsDataNotifierListener` does not refetch the inbox on `INTENT_OPERATION_UPDATED`.
- [ ] [unit] After a reconnect (`auth_ok` after a drop) every open operation is read once.
- [ ] [unit] The operation schema accepts a response without `issue`, `fundsLocation`, `stages` and `refund.scope` (backend 0.1.4) and one with them (0.1.5).
- [ ] [unit] Every one of the 22 codes of section 6.7 has copy; an unknown code renders the `userAction` fallback with the operation ID and blocks nothing.
- [ ] [unit] `refund.scope: "EXCESS"` does not close the record and does not stop the poll; `"FULL"` does.
- [ ] [unit] `FUNDING_EXPIRED` with a locally known sent deposit keeps polling and does not offer a new transfer.
- [ ] [unit] The success toast is emitted once, on `settlement.status: CONFIRMED`, whether it was learned from a frame or from a poll; `WRAPPED` alone emits none.
- [ ] [unit] No `CONTACT_SUPPORT` state offers a second payment or creates a replacement operation.
- [ ] [staging] With the transfer screen closed and another page open, a real transfer updates the widget within a couple of seconds of each visible change and ends with one success toast. This is the first end-to-end run of the whole path; report the timings to the backend team.
- [ ] [staging] With the notifier stopped, the same transfer completes on the poll alone.
- [ ] [code review] Nothing renders, funds or closes from the frame payload alone.

## 10. Server facts not to trip over

1. **`kind` is always `null`.** `NotificationsListener` builds wallet toasts from `kind` and therefore stays silent on this frame. That is the wanted behaviour: the toast comes from the read (section 7), not from the frame. Do not add copy keyed on the frame to the `kind` table.
2. **The event has no `since`.** Only the REST `issue` has it.
3. **`sequence` is a string**, can exceed 2^53, and is not an ordering.
4. **`settlementStatus: NOT_TRACKED` after `WRAPPED` is temporary** in production (it becomes `PENDING` when the mint watcher picks the wrap up). The tracker's existing two-hour cut-off for that state stays as the safety net.
5. **One bus for two environments, for now.** Until the mainnet event bus exists, the same topic feeds the production and the test notifier. Frames for operations of the other environment are expected; rule 5 of section 8 covers them.
6. **The recipient is not always the creator.** A wallet can receive frames for a transfer somebody else sends to it. Without the capability the app cannot read that operation and shows nothing. Whether such incoming transfers should be visible is a product question for a later stage (it would need the RWA backend inbox), not part of this task.
7. **A publisher outage delays frames and nothing else.** Events wait in the backend's database for up to six hours and are sent when it returns. Older ones are dropped, and an operation that was announced before is announced once more with its current state. No operation depends on the publisher.
