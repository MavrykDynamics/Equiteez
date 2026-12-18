# Permit deployment evidence

Captured on October 22, 2026 from Basenet (`https://basenet.rpc.mavryk.network`, chain `NetXmtMsNf69w1w`) at block `BLLjdfnNHhsha7cCuCqnxF173Z69LeG3U2vVSWFg47KYPx26MRi`: orderbook `KT19ACYQCndgTJTaD2hTvpkBmmyEDxq7fZjM`, RWA token `KT18jYZuGDajywWdCniEkfxdPeRWZFyrEuUg`, quote token `KT1Pn5Zpx1bJx5H51btk92pfwvUMCKtp2Q2v`.

Script files contain complete RPC script/storage JSON, compactly reserialized. `relay-config.json` is a live HTTP 200 response, not a permanent production allowlist. Runtime always checks current config and executable generation separately.

The orderbook stores executable lambdas in big map 3834. `lambdaPermitAndExecute.json` and `lambdaPlaceSellOrder.json` are exact RPC bytes values at that block. Their keys are the script expressions of the packed strings `lambdaPermitAndExecute` and `lambdaPlaceSellOrder`. The latter pushes token ID 0 for the RWA transfer; sell signing checks this lambda fingerprint and the selected ID. Do not silently admit changed generations.

## December 2026 orderbook

`orderbook-2026-12.json` is the orderbook deployed on Basenet on December 17, 2026, the same code at all eight addresses `/relay/config` listed: script, permit and sell lambdas at the recorded block, plus one ed25519 vector (an empty cancellation) the node accepted in `run_code`. The key was random, unfunded and discarded.

Against the October script, `permitAndExecute` and its actions are identical. The currency record gained `isPaused`, and the sell lambda differs only by that field's type, so it still transfers token ID 0.

In the same simulation, signed `permitPlaceBuyOrder`, `permitPlaceSellOrder`, `permitCancelOrders` and `permitProcessRefund` passed the signature check and stopped later, as expected for an unknown wallet (`ERROR_MEMBER_KYC_RECORD_NOT_FOUND`, `ERROR_NOT_INITIATOR`). The same calls signed over the next counter failed with `ERROR_PERMIT_MISSIGNED`.

## Signature evidence

`signature-vectors.json` and `orderbook-signature-vectors.json` contain six public vectors with ephemeral, unfunded test identities. Private keys were discarded and are not stored. Key generation/signing used installed stablelib Ed25519 and elliptic secp256k1/P-256 implementations; these are fixture creation tools, not runtime signing dependencies. Each file records this provenance. These are generated test vectors with **live RPC interpreter acceptance**, not captured user-wallet signatures or relay acceptance.

The quote vectors grant an operator for token ID 0 on the captured quote token. Orderbook vectors use an empty cancellation list to isolate signature handling. Empty cancellations are deliberately rejected by the application and HTTP adapter; they are not relay acceptance examples.

Every vector records action, raw packed action, blake2b-256 action hash, packed domain, public key/address, signature and expected transfer parameters. The signed domain is `pair(pair(chain_id, contract), pair(counter, pair(actionHash, deadline)))`. Both complete contracts accepted all three curves with RPC `run_code` HTTP 200. The orderbook simulation executes the captured permit lambda from the pinned big map.

The SDK's timestamp packing requires care: a numeric timestamp **string** was packed differently from the node and initially caused `ERROR_PERMIT_MISSIGNED`. Convert whole-second deadlines to RFC3339 for both packing and transfer construction. The final saved vectors use that correction; tests pin the bytes. Do not hash the packed envelope before passing it to Beacon or the local verifier: Taquito's verifier performs the single signing hash internally.

To reproduce each read-only simulation, POST to `{rpc}/chains/main/blocks/{block}/helpers/scripts/run_code` with:

- `script` and `storage` from that contract's captured script JSON;
- `input` from the vector's `operation.parameter.value`;
- `entrypoint: "permitAndExecute"`, `self: vector.contract`, `chain_id: vector.chainId`;
- `source` and `payer`: `vector.wallet`;
- `amount: "0"`, `gas: "1040000"`, `now: vector.rpcVerification.now`.

This is simulation only; do not inject these authorizations. The block and explicit simulation time keep the tests reproducible after their deadlines expire. No API authentication is required for the public RPC simulation.

## Golden vectors

`golden-vectors.json` comes from the contracts repo, `MavrykDynamics/rwa-marketplace`, where `src/contracts/test/vectors/generatePermitVectors.ts` generates it. Copy it here unchanged. It covers every permit variant of an orderbook, a base token, the quote token and the KYC contract on basenet, with the top-up signed on all three curves and its deadline written three ways. Every byte is the node's `pack_data` output. Each signature at the signer's stored counter passed the deployed contract's signature check in `run_code` at the pinned block, and the same call signed over the next counter failed with `ERROR_PERMIT_MISSIGNED`. Its keys were unfunded and discarded, and every deadline is an hour after that block. `app/contracts/permitGoldenVectors.test.ts` checks `encodePermit` and `verifyPermitSignature` against all of them. The gas station checks its encoder against the same file.

## Limits

No wallet extension integration or successful authenticated relay mutation was tested. The supplied authentication signatures are not permit vectors and are not stored here. The latest authenticated reads returned HTTP 401; earlier Cloudflare denials remain historical evidence in the other fixture bundle.

The top-up HTTP route still omits the signed deadline. Its reconstruction rule has not been specified or verified. The builder can construct/review a transfer from live fee config, but signing is blocked rather than guessing a deadline the backend cannot reproduce. Top-up idempotency/recovery and product Credit denomination are separate unresolved questions.
