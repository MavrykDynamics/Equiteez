// @vitest-environment jsdom
import { BigNumber } from "bignumber.js";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  IntentsApiError,
  type IntentCredentials,
  type IntentOperation,
  type IntentOperationRequest,
  type IntentPreviewRequest,
  type IntentsApi,
} from "~/lib/apis/intents";
import {
  createIntentsMockApi,
  type IntentsMockScenario,
} from "~/lib/apis/intents/intents.mock";
import { USDT_BRIDGE } from "~/consts/usdtBridge";
import {
  INTENT_BRIDGE_DESTINATION,
  INTENT_BRIDGE_OPTION,
} from "~/lib/intents/intentBridge";
import { isOperationCapability } from "~/lib/intents/intentCapability";
import {
  emptyIntentHoldings,
  type IntentHoldings,
} from "~/lib/intents/intentHoldings";
import {
  fixtureOperationId,
  fixtureOption,
  fixtureSolanaOption,
  fixtureSolanaRefund,
  memoryStorage,
  operation as fixtureOperation,
  record as fixtureRecord,
} from "~/lib/intents/intents.fixtures";
import type { EthereumContext } from "~/providers/EthereumProvider/ethereum.provider.types";
import { IntentOperations } from "~/providers/TransactionsProvider/intentOperations";
import {
  createFakeWalletAdapter,
  fakeIntentWalletsContext,
} from "~/lib/intents/wallets/intentWallet.fixtures";
import type { IntentWalletsContext } from "~/providers/IntentWalletsProvider/IntentWalletsProvider";
import {
  getIntentsOperationView,
  useIntentsDeposit,
} from "./useIntentsDeposit";

const accountA = "mv19MAVgCDwzuNMWprbHrUZhznoH8n9NWGWt";
const accountB = `mv1${"2".repeat(33)}`;
const sourceA = "0x1111111111111111111111111111111111111111" as const;
const sourceB = "0x4444444444444444444444444444444444444444" as const;
/** 25 USDC on Base (6 decimals). */
const AMOUNT = "25000000";

const mocks = vi.hoisted(() => ({
  api: null as unknown as IntentsMockApi,
  ctx: {
    account: null as string | null,
    intentSession: null as unknown,
    refreshIntent: (() => {}) as (localId?: string) => void,
  },
  wallet: null as unknown as EthereumContext,
  result: null as unknown as ReturnType<typeof useIntentsDeposit>,
  fund: vi.fn(),
  previewCalls: 0,
  intentWallets: null as unknown as IntentWalletsContext,
  holdings: null as unknown as IntentHoldings,
  holdingsParams: null as unknown as {
    evmOwner: string | null;
    enabled: boolean;
  },
  depositAvailability: { isAllowed: true } as
    | { isAllowed: true }
    | { isAllowed: false; reason: string },
  isCatalogDown: false,
  switchChainAsync: vi.fn(),
  bridge: {
    state: null,
    submit: vi.fn(),
    checkConfirmation: vi.fn(),
    reset: vi.fn(),
  },
}));
type IntentsMockApi = IntentsApi & {
  simulateDeposit(capability: string, operationId: string): void;
};

vi.mock("~/lib/apis/intents", async (original) => ({
  ...(await original<typeof import("~/lib/apis/intents")>()),
  getIntentsApi: () => mocks.api,
}));
vi.mock("~/hooks/useIntentsCatalog", async () => {
  const fixtures = await import("~/lib/intents/intents.fixtures");
  return {
    useIntentsCatalog: () =>
      mocks.isCatalogDown
        ? {
            catalog: null,
            status: "error",
            error: null,
            refetch: async () => ({ error: null }),
          }
        : {
            catalog: fixtures.fixtureCatalog,
            status: "ready",
            error: null,
            refetch: async () => ({ error: null }),
          },
  };
});
// The live preview is the fixture; the review refreshes it from the mock API.
vi.mock("~/hooks/useIntentsPreview", async () => {
  const fixtures = await import("~/lib/intents/intents.fixtures");
  return {
    useIntentsPreview: (request: IntentPreviewRequest | null) => ({
      preview: request ? fixtures.preview() : undefined,
      status: request ? "ready" : "idle",
      error: null,
      refetch: vi.fn(),
      fetchFresh: (input: IntentPreviewRequest) => {
        mocks.previewCalls += 1;
        return mocks.api.previewQuote(input);
      },
    }),
  };
});
vi.mock("~/providers/EthereumProvider/hooks/useIntentSourceBalance", () => ({
  useIntentSourceBalance: () => ({
    balance: new BigNumber(100),
    status: "ready",
    refetch: vi.fn(),
  }),
}));
vi.mock("~/providers/EthereumProvider/hooks/useUsdtBridgeEstimate", () => ({
  useUsdtBridgeEstimate: () => ({
    isLoading: false,
    fee: null,
    symbol: "ETH",
    time: null,
  }),
}));
vi.mock("~/providers/EthereumProvider/hooks/useIntentsFunding", () => ({
  useIntentsFunding: () => ({
    fund: mocks.fund,
    busyId: null,
    error: null,
    clearError: vi.fn(),
  }),
}));
vi.mock("wagmi", () => ({
  useSwitchChain: () => ({
    switchChainAsync: mocks.switchChainAsync,
    isPending: false,
  }),
  useConfig: () => ({
    chains: [{ id: 421614 }, { id: 1 }, { id: 8453 }, { id: 42161 }],
  }),
}));
vi.mock("~/hooks/useIntentWalletHoldings", () => ({
  useIntentWalletHoldings: (params: {
    evmOwner: string | null;
    enabled: boolean;
  }) => {
    mocks.holdingsParams = params;
    return mocks.holdings;
  },
}));
vi.mock("~/providers/IntentWalletsProvider/IntentWalletsProvider", () => ({
  useIntentWalletsContext: () => mocks.intentWallets,
}));
vi.mock("~/providers/TransactionsProvider/TransactionsProvider", () => ({
  useTransactionsContext: () => mocks.ctx,
}));
vi.mock("~/providers/WalletProvider/useActionAvailability", () => ({
  useActionAvailability: () => mocks.depositAvailability,
}));

function Harness() {
  mocks.result = useIntentsDeposit({
    recipient: mocks.ctx.account,
    ethereumWallet: mocks.wallet,
  });
  return null;
}

let root: Root;
let clock = 0;
let scenario: IntentsMockScenario | null = null;
let hasSelected = false;
/** Renders; the first render of a test selects USDC on Base (EVM token). */
const render = async () => {
  await act(async () => root.render(<Harness />));
  if (hasSelected) return;
  hasSelected = true;
  await act(async () => mocks.result.selectAsset(fixtureOption.assetId));
};
const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => (resolve = res));
  return { promise, resolve };
};
type Created = Awaited<ReturnType<IntentsApi["createOperation"]>>;

function signIn(account: string, source: `0x${string}` | null = sourceA) {
  mocks.ctx = {
    account,
    intentSession: new IntentOperations(account, "mock", () => memoryStorage()),
    refreshIntent: vi.fn(),
  };
  mocks.wallet = {
    userAddress: source,
    isConnected: Boolean(source),
    chainId: 8453,
    bridge: mocks.bridge,
  } as unknown as EthereumContext;
}
const store = () => mocks.ctx.intentSession as IntentOperations;
const records = () => [...store().getSnapshot().records.values()];

async function reachReview(amount = 25) {
  await act(async () => mocks.result.setAmount(new BigNumber(amount)));
  await act(async () => mocks.result.startReview());
  expect(mocks.result.review.phase).toBe("review");
}
/** Plays the tracker: lets the mock prepare the quote and applies the GET. */
async function publishQuote(advanceMs = 1_500) {
  clock += advanceMs;
  const record = records().find((item) => item.operationId)!;
  const operation = await mocks.api.getOperation(
    record.capability,
    record.operationId!
  );
  await act(async () => {
    store().applyBackend(record.localId, operation);
  });
  return store().get(record.localId)!;
}
async function reachReady() {
  await render();
  await reachReview();
  await act(async () => mocks.result.confirmRequest());
  expect(mocks.result.review.phase).toBe("operation");
  const record = await publishQuote();
  expect(mocks.result.operationView).toEqual({ status: "ready" });
  return record;
}
const reviewOf = () =>
  mocks.result.review as Extract<
    typeof mocks.result.review,
    { phase: "review" | "creating" | "operation" }
  >;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  clock = Date.now();
  scenario = null;
  mocks.previewCalls = 0;
  mocks.intentWallets = fakeIntentWalletsContext();
  mocks.holdings = emptyIntentHoldings;
  mocks.depositAvailability = { isAllowed: true };
  mocks.isCatalogDown = false;
  mocks.switchChainAsync.mockReset();
  mocks.bridge.submit.mockReset();
  mocks.bridge.reset.mockReset();
  hasSelected = false;
  mocks.fund.mockReset();
  // A non-mock env: wallet sends are disabled against the "mock" env.
  mocks.api = {
    ...createIntentsMockApi({
      storage: () => memoryStorage(),
      now: () => clock,
      latencyMs: 0,
      getScenario: () => scenario,
    }),
    env: "test",
  };
  signIn(accountA);
  root = createRoot(document.createElement("div"));
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
});

const holdingsOf = (balances: Record<string, bigint | null>) => ({
  ...emptyIntentHoldings,
  balances: new Map(Object.entries(balances)),
});

describe("wallet holdings", () => {
  /** Renders without the default pick, as a user who has not chosen yet. */
  const renderUnpicked = async () => {
    hasSelected = true;
    await render();
  };

  it("scans the lower-cased EVM wallet while the catalog is available", async () => {
    mocks.wallet = {
      ...mocks.wallet,
      userAddress: "0xAbCd000000000000000000000000000000000001",
    } as EthereumContext;
    await renderUnpicked();
    expect(mocks.holdingsParams).toMatchObject({
      evmOwner: "0xabcd000000000000000000000000000000000001",
      enabled: true,
    });
  });

  it("starts from the first held asset until the user picks one", async () => {
    mocks.holdings = holdingsOf({ [fixtureOption.assetId]: 5n });
    await renderUnpicked();
    expect(mocks.result.selected?.assetId).toBe(fixtureOption.assetId);
  });

  it("never overrides an explicit pick", async () => {
    await renderUnpicked();
    await act(async () =>
      mocks.result.selectAsset(fixtureSolanaOption.assetId)
    );
    mocks.holdings = holdingsOf({ [fixtureOption.assetId]: 5n });
    await render();
    expect(mocks.result.selected?.assetId).toBe(fixtureSolanaOption.assetId);
  });

  it("keeps the default when nothing is held", async () => {
    await renderUnpicked();
    const initial = mocks.result.selected?.assetId;
    mocks.holdings = holdingsOf({ [fixtureOption.assetId]: 0n });
    await render();
    expect(mocks.result.selected?.assetId).toBe(initial);
  });
});

describe("form and local review", () => {
  it("builds the exact request from a fresh preview with the wallet as refund address", async () => {
    await render();
    expect(mocks.result.canWalletSend).toBe(true);
    expect(mocks.result.isRefundFromWallet).toBe(true);
    await reachReview();
    expect(mocks.previewCalls).toBe(1);
    const review = reviewOf();
    expect(review.request).toEqual({
      sourceAssetId: fixtureOption.assetId,
      settlementTokenId: "usdt0-arbitrum",
      settlementTokenVersion: 1,
      recipient: accountA,
      refundAddress: sourceA,
      amountIn: AMOUNT,
      slippageBps: 10,
      acceptedMinAmountOut: review.preview.bridgeableMinAmountOut,
    });
    expect(review.sourceWallet).toBe(sourceA);
    // Nothing was persisted or sent yet.
    expect(records()).toHaveLength(0);
  });

  it("needs a confirmed, valid refund address for non-EVM assets", async () => {
    await render();
    await act(async () =>
      mocks.result.selectAsset(fixtureSolanaOption.assetId)
    );
    await act(async () => mocks.result.setAmount(new BigNumber(1)));
    expect(mocks.result.canWalletSend).toBe(false);
    expect(mocks.result.canReview).toBe(false);
    await act(async () => mocks.result.setRefundInput(sourceA));
    expect(mocks.result.refundError).toMatch(/not a valid Solana address/);
    await act(async () => mocks.result.setRefundInput(fixtureSolanaRefund));
    expect(mocks.result.refundError).toBeNull();
    expect(mocks.result.canReview).toBe(false);
    await act(async () => mocks.result.setIsRefundConfirmed(true));
    expect(mocks.result.canReview).toBe(true);
    await act(async () => mocks.result.startReview());
    expect(reviewOf().request).toMatchObject({
      sourceAssetId: fixtureSolanaOption.assetId,
      refundAddress: fixtureSolanaRefund,
      amountIn: "1000000000",
    });
    expect(reviewOf().sourceWallet).toBeUndefined();
    // Editing the address needs a new confirmation.
    await act(async () =>
      mocks.result.setRefundInput(`${fixtureSolanaRefund} `)
    );
    expect(mocks.result.isRefundConfirmed).toBe(false);
  });

  it("uses a connected Solana wallet as the sending wallet and refund address", async () => {
    const adapter = createFakeWalletAdapter("solana", {
      address: fixtureSolanaRefund,
      walletName: "Phantom",
    });
    mocks.intentWallets = fakeIntentWalletsContext(
      {
        solana: {
          walletId: "fake",
          walletName: "Phantom",
          address: fixtureSolanaRefund,
        },
      },
      { solana: adapter }
    );
    await render();
    await act(async () =>
      mocks.result.selectAsset(fixtureSolanaOption.assetId)
    );
    expect(mocks.result.canWalletSend).toBe(true);
    expect(mocks.result.sendingWalletName).toBe("Phantom");
    expect(mocks.result.isRefundFromWallet).toBe(true);
    await act(async () => mocks.result.setAmount(new BigNumber(1)));
    expect(mocks.result.canReview).toBe(true);
    await act(async () => mocks.result.startReview());
    expect(reviewOf().request.refundAddress).toBe(fixtureSolanaRefund);
    expect(reviewOf().sourceWallet).toEqual({
      walletId: "fake",
      walletName: "Phantom",
      address: fixtureSolanaRefund,
    });
    await act(async () => mocks.result.confirmRequest());
    expect(records()[0]).toMatchObject({
      sourceWallet: fixtureSolanaRefund,
      sourceWalletId: "fake",
      sourceWalletName: "Phantom",
    });
  });

  it("prices an amount above the balance but does not review it", async () => {
    await render();
    await act(async () => mocks.result.setAmount(new BigNumber(250)));
    expect(mocks.result.amountError).toMatch(/Insufficient/);
    expect(mocks.result.previewStatus).toBe("ready");
    expect(mocks.result.preview).toBeDefined();
    expect(mocks.result.canReview).toBe(false);
    await act(async () => mocks.result.startReview());
    expect(mocks.result.review.phase).toBe("form");
  });

  it("asks for a refund address when no EVM wallet is connected", async () => {
    signIn(accountA, null);
    await render();
    expect(mocks.result.canWalletSend).toBe(false);
    expect(mocks.result.isRefundFromWallet).toBe(false);
    await act(async () => mocks.result.setAmount(new BigNumber(25)));
    expect(mocks.result.canReview).toBe(false);
  });

  it("never sends from a wallet against the mock API", async () => {
    mocks.api = { ...mocks.api, env: "mock" };
    await render();
    expect(mocks.result.canWalletSend).toBe(false);
  });

  it("clears the review when the source wallet changes", async () => {
    await render();
    await reachReview();
    const current = mocks.ctx.intentSession;
    signIn(accountA, sourceB);
    mocks.ctx.intentSession = current;
    await render();
    expect(mocks.result.review.phase).toBe("form");
  });

  it("only allows mv1 recipients", async () => {
    signIn(`mv2${"2".repeat(33)}`);
    await render();
    await act(async () => mocks.result.setAmount(new BigNumber(2)));
    expect(mocks.result.canReview).toBe(false);
    expect(mocks.result.sessionError).toMatch(/only go to mv1/);
  });

  it("blocks review when the wallet may not receive deposits", async () => {
    mocks.depositAvailability = {
      isAllowed: false,
      reason: "Not available for email wallets yet.",
    };
    signIn(accountA);
    await render();
    await act(async () => mocks.result.setAmount(new BigNumber(2)));
    expect(mocks.result.canReview).toBe(false);
    expect(mocks.result.sessionError).toBe(
      "Not available for email wallets yet."
    );
  });

  it("blocks review without an authenticated tracking session", async () => {
    mocks.ctx = { account: null, intentSession: null, refreshIntent: vi.fn() };
    await act(async () =>
      root.render(<HarnessWithRecipient recipient={accountA} />)
    );
    expect(mocks.result.canReview).toBe(false);
    expect(mocks.result.sessionError).toMatch(/session is not ready/);
  });

  it("re-prices an expired preview on confirm and asks again when the minimum changed", async () => {
    // Previews from the mock clock are already past their 30s freshness.
    clock = Date.now() - 60_000;
    const preview = mocks.api.previewQuote.bind(mocks.api);
    let calls = 0;
    mocks.api.previewQuote = async (input, options) => {
      const quote = await preview(input, options);
      calls += 1;
      return calls === 1
        ? quote
        : { ...quote, bridgeableMinAmountOut: "24000000" };
    };
    await render();
    await reachReview();
    await act(async () => mocks.result.confirmRequest());
    expect(mocks.result.review.phase).toBe("review");
    expect(mocks.result.reviewError).toBeNull();
    expect(mocks.result.reviewNotice).toMatch(/price changed/);
    expect(reviewOf().request.acceptedMinAmountOut).toBe("24000000");
    // Nothing was persisted for the outdated price.
    expect(records()).toHaveLength(0);
  });
});

describe("persisted operation", () => {
  it("persists capability, key and request before the POST; funding needs published instructions", async () => {
    const pending = deferred<Created>();
    const create = mocks.api.createOperation.bind(mocks.api);
    let created!: Promise<Created>;
    mocks.api.createOperation = (credentials, body) => {
      created = create(credentials, body);
      return pending.promise;
    };
    await render();
    await reachReview();
    let confirm!: Promise<void>;
    await act(async () => {
      confirm = mocks.result.confirmRequest();
    });
    expect(mocks.result.review.phase).toBe("creating");
    const [local] = records();
    expect(isOperationCapability(local.capability)).toBe(true);
    expect(local.idempotencyKey).toMatch(/^[!-~]{8,128}$/);
    expect(local.request.amountIn).toBe(AMOUNT);
    expect(local.sourceWallet).toBe(sourceA);
    expect(local.operationId).toBeUndefined();
    await act(async () => {
      pending.resolve(await created);
      await confirm;
    });
    expect(mocks.result.review.phase).toBe("operation");
    expect(mocks.result.operationView).toEqual({ status: "preparing" });
    expect(mocks.ctx.refreshIntent).toHaveBeenCalledWith(local.localId);
    const ready = await publishQuote();
    expect(mocks.result.operationView).toEqual({ status: "ready" });
    expect(ready.backend?.fundingInstructions?.depositAddress).toMatch(
      /^0x[0-9a-f]{40}$/
    );
  });

  it("reuses the same capability, key and body across double clicks and lost responses", async () => {
    const create = mocks.api.createOperation.bind(mocks.api);
    const calls: [IntentCredentials, IntentOperationRequest][] = [];
    mocks.api.createOperation = async (credentials, body) => {
      calls.push([credentials, body]);
      // Committed, but the response is lost.
      const result = await create(credentials, body);
      if (calls.length === 1) throw new IntentsApiError("NETWORK", "offline");
      return result;
    };
    await render();
    await reachReview();
    await act(async () => {
      void mocks.result.confirmRequest();
      void mocks.result.confirmRequest();
    });
    expect(calls).toHaveLength(1);
    expect(mocks.result.review.phase).toBe("review");
    expect(mocks.result.reviewError).toMatch(/will not be duplicated/);
    await act(async () => mocks.result.confirmRequest());
    expect(calls).toHaveLength(2);
    expect(calls[1]).toEqual(calls[0]);
    expect(records()).toHaveLength(1);
    expect(mocks.result.review.phase).toBe("operation");
  });

  it("uses a fresh scope after a definitive rejection", async () => {
    const create = mocks.api.createOperation.bind(mocks.api);
    const scopes: IntentCredentials[] = [];
    mocks.api.createOperation = async (credentials, body) => {
      scopes.push(credentials);
      if (scopes.length === 1)
        throw new IntentsApiError(
          "PROVIDER_REJECTED",
          "no quote",
          409,
          "req-9"
        );
      return create(credentials, body);
    };
    await render();
    await reachReview();
    await act(async () => mocks.result.confirmRequest());
    expect(mocks.result.reviewError).toMatch(/No price is available.*req-9/);
    expect(records()[0].fundingState).toBe("abandoned");
    await act(async () => mocks.result.confirmRequest());
    expect(scopes[1].capability).not.toBe(scopes[0].capability);
    expect(scopes[1].idempotencyKey).not.toBe(scopes[0].idempotencyKey);
    expect(mocks.result.review.phase).toBe("operation");
  });

  it("drops a late response after the Equiteez account changes", async () => {
    const pending = deferred<Created>();
    const create = mocks.api.createOperation.bind(mocks.api);
    let created!: Promise<Created>;
    mocks.api.createOperation = (credentials, body) => {
      created = create(credentials, body);
      return pending.promise;
    };
    await render();
    await reachReview();
    const oldSession = store();
    let confirm!: Promise<void>;
    await act(async () => {
      confirm = mocks.result.confirmRequest();
    });
    signIn(accountB);
    await render();
    await act(async () => {
      pending.resolve(await created);
      await confirm;
    });
    expect(mocks.result.review.phase).toBe("form");
    const [old] = oldSession.getSnapshot().records.values();
    expect(old.fundingState).toBe("abandoned");
    expect(records()).toHaveLength(0);
  });

  it("refuses to continue with an operation that differs from the request", async () => {
    const create = mocks.api.createOperation.bind(mocks.api);
    mocks.api.createOperation = async (credentials, body) => {
      const result = await create(credentials, body);
      return {
        ...result,
        operation: { ...result.operation, recipient: accountB },
      };
    };
    await render();
    await reachReview();
    await act(async () => mocks.result.confirmRequest());
    expect(mocks.result.review.phase).toBe("form");
    expect(mocks.result.reviewError).toMatch(/does not match/);
    expect(records()[0].fundingState).toBe("abandoned");
  });

  it("returns to the form when no quote meets the accepted minimum", async () => {
    scenario = "reject";
    await render();
    await reachReview();
    await act(async () => mocks.result.confirmRequest());
    await publishQuote();
    expect(mocks.result.review.phase).toBe("form");
    expect(mocks.result.reviewError).toMatch(/couldn't get a price/);
  });

  it("returns to the form when instructions expire before funding", async () => {
    scenario = "expire";
    await reachReady();
    await publishQuote(21_000);
    expect(mocks.result.review.phase).toBe("form");
    expect(mocks.result.reviewError).toMatch(/deposit window closed/);
  });

  it("shows paused funding without a send action", async () => {
    scenario = "paused";
    await render();
    await reachReview();
    await act(async () => mocks.result.confirmRequest());
    await publishQuote();
    expect(mocks.result.operationView).toEqual({ status: "paused" });
  });

  it("abandons an unfunded operation when the review is cancelled", async () => {
    await reachReady();
    await act(async () => mocks.result.cancelReview());
    expect(records()[0].fundingState).toBe("abandoned");
    expect(mocks.result.review.phase).toBe("form");
  });

  it("generates a fresh capability and idempotency key for every operation", async () => {
    await reachReady();
    await act(async () => mocks.result.cancelReview());
    await reachReview();
    await act(async () => mocks.result.confirmRequest());
    const [first, second] = records();
    expect(records()).toHaveLength(2);
    expect(isOperationCapability(second.capability)).toBe(true);
    expect(second.capability).not.toBe(first.capability);
    expect(second.idempotencyKey).not.toBe(first.idempotencyKey);
  });
});

describe("funding hand-off", () => {
  it("funds the captured session with the reviewed quote and reports staleness", async () => {
    const record = await reachReady();
    const session = store();
    await act(async () => mocks.result.fund());
    expect(mocks.fund).toHaveBeenCalledWith(
      session,
      record.localId,
      record.backend!.fundingInstructions!.quoteId,
      expect.any(Function)
    );
    const isCurrent = mocks.fund.mock.calls[0][3] as () => boolean;
    expect(isCurrent()).toBe(true);
    signIn(accountB);
    await render();
    expect(isCurrent()).toBe(false);
    expect(mocks.result.review.phase).toBe("form");
  });

  it("keeps a funded operation when inputs change, but not across accounts", async () => {
    const record = await reachReady();
    const session = store();
    session.upsert({
      ...session.get(record.localId)!,
      fundingState: "broadcast",
      sourceHashes: [`0x${"a".repeat(64)}`],
      sequence: session.get(record.localId)!.sequence + 1,
    });
    await render();
    expect(mocks.result.hasFundingStarted).toBe(true);
    expect(mocks.result.review.phase).toBe("tracking");
    signIn(accountA, sourceB);
    mocks.ctx.intentSession = session;
    await render();
    expect(mocks.result.review.phase).toBe("tracking");
    signIn(accountB);
    await render();
    expect(mocks.result.review.phase).toBe("form");
    expect(mocks.result.reviewError).toBeNull();
    expect(session.get(record.localId)?.fundingState).toBe("broadcast");
  });

  it("follows the operation when the backend saw funds", async () => {
    const record = await reachReady();
    mocks.api.simulateDeposit(record.capability, record.operationId!);
    await publishQuote(0);
    expect(mocks.result.review).toMatchObject({
      phase: "tracking",
      localId: record.localId,
    });
  });
});

describe("one-click wallet send", () => {
  it("asks the reviewed wallet once, as soon as the address is published", async () => {
    const record = await reachReady();
    expect(mocks.result.isWalletSend).toBe(true);
    expect(mocks.fund).toHaveBeenCalledOnce();
    expect(mocks.fund).toHaveBeenCalledWith(
      store(),
      record.localId,
      record.backend!.fundingInstructions!.quoteId,
      expect.any(Function)
    );
    // Re-renders and polls never prompt again; a retry is the user's call.
    await render();
    await publishQuote(0);
    expect(mocks.fund).toHaveBeenCalledOnce();
  });
});

describe("manual deposit", () => {
  it("follows the operation once the user reports sending from another wallet", async () => {
    await render();
    await reachReview();
    await act(async () => mocks.result.confirmRequest());
    // "Pay from another wallet": the deposit address instead of a prompt.
    await act(async () => mocks.result.showDepositAddress());
    const record = await publishQuote();
    expect(mocks.result.operationView).toEqual({ status: "ready" });
    expect(mocks.result.isWalletSend).toBe(false);
    await act(async () => mocks.result.markSent());
    expect(store().get(record.localId)?.fundingState).toBe("external");
    expect(mocks.ctx.refreshIntent).toHaveBeenCalledWith(record.localId);
    expect(mocks.result.review).toMatchObject({
      phase: "tracking",
      localId: record.localId,
    });
    expect(mocks.fund).not.toHaveBeenCalled();
  });

  it("keeps a published address on screen when the inputs change", async () => {
    await reachReady();
    await act(async () => mocks.result.setAmount(new BigNumber(30)));
    expect(mocks.result.review.phase).toBe("operation");
  });
});

describe("resume", () => {
  it("resumes the newest unfinished committed operation, never an unfunded one", async () => {
    const unfunded = await reachReady();
    await act(async () => mocks.result.cancelReview());
    let found = false;
    await act(async () => {
      found = mocks.result.resumeActive();
    });
    expect(found).toBe(false);

    await reachReview();
    await act(async () => mocks.result.confirmRequest());
    const funded = records().find((item) => item.localId !== unfunded.localId)!;
    store().upsert({
      ...store().get(funded.localId)!,
      fundingState: "unknown",
      sourceHashes: [`0x${"a".repeat(64)}`],
      sequence: store().get(funded.localId)!.sequence + 1,
    });
    await render();
    await act(async () => mocks.result.cancelReview());
    await act(async () => {
      found = mocks.result.resumeActive();
    });
    expect(found).toBe(true);
    expect(mocks.result.review).toMatchObject({
      phase: "tracking",
      localId: funded.localId,
    });
  });
});

function HarnessWithRecipient({ recipient }: { recipient: string }) {
  mocks.result = useIntentsDeposit({ recipient, ethereumWallet: mocks.wallet });
  return null;
}

describe("direct bridge (USDT on the bridge chain)", () => {
  const selectBridge = async () => {
    hasSelected = true;
    await render();
    await act(async () =>
      mocks.result.selectAsset(INTENT_BRIDGE_OPTION.assetId)
    );
  };

  it("is offered first, with the 1Click assets", async () => {
    hasSelected = true;
    await render();
    const ids = mocks.result.catalog.options.map((option) => option.assetId);
    expect(ids[0]).toBe(INTENT_BRIDGE_OPTION.assetId);
    expect(ids).toContain(fixtureOption.assetId);
    expect(mocks.result.isBridgeOnly).toBe(false);
  });

  it("stays available when the 1Click metadata is not", async () => {
    mocks.isCatalogDown = true;
    hasSelected = true;
    await render();
    expect(
      mocks.result.catalog.options.map((option) => option.assetId)
    ).toEqual([INTENT_BRIDGE_OPTION.assetId]);
    expect(mocks.result.isBridge).toBe(true);
    expect(mocks.result.isBridgeOnly).toBe(true);
  });

  it("reviews 1:1 into wUSDT without a 1Click preview or refund address", async () => {
    await selectBridge();
    await act(async () => mocks.result.setAmount(new BigNumber(10)));
    expect(mocks.result.isBridge).toBe(true);
    expect(mocks.result.isRefundFromWallet).toBe(true);
    expect(mocks.result.destination).toEqual(INTENT_BRIDGE_DESTINATION);
    expect(mocks.result.canReview).toBe(true);
    await act(async () => mocks.result.startReview());
    expect(mocks.previewCalls).toBe(0);
    expect(mocks.result.review.phase).toBe("form");
    expect(mocks.result.bridgeView).toBe("review");
    expect(mocks.result.bridgeReview).toMatchObject({
      recipient: accountA,
      sourceWallet: sourceA,
    });
    expect(mocks.result.bridgeReview?.amount.toFixed()).toBe("10");
    expect(records()).toHaveLength(0);
  });

  it("switches the wallet to the bridge chain, then submits through the bridge", async () => {
    mocks.bridge.submit.mockImplementation(
      async (_amount, _recipient, onTrack?: (id: string) => void) =>
        onTrack?.("bridge-1")
    );
    await selectBridge();
    await act(async () => mocks.result.setAmount(new BigNumber(10)));
    await act(async () => mocks.result.startReview());
    await act(async () => mocks.result.confirmBridge());
    expect(mocks.switchChainAsync).toHaveBeenCalledWith({
      chainId: USDT_BRIDGE.chainId,
    });
    expect(mocks.bridge.submit).toHaveBeenCalledTimes(1);
    const [amount, recipient] = mocks.bridge.submit.mock.calls[0];
    expect((amount as BigNumber).toFixed()).toBe("10");
    expect(recipient).toBe(accountA);
    expect(mocks.result.bridgeError).toBeNull();
  });

  it("does not submit when the wallet cannot switch networks", async () => {
    mocks.switchChainAsync.mockRejectedValue(new Error("rejected"));
    await selectBridge();
    await act(async () => mocks.result.setAmount(new BigNumber(10)));
    await act(async () => mocks.result.startReview());
    await act(async () => mocks.result.confirmBridge());
    expect(mocks.bridge.submit).not.toHaveBeenCalled();
    expect(mocks.result.bridgeError).toMatch(/Unable to switch networks/);
  });

  it("explains a submit that never started", async () => {
    mocks.wallet = {
      ...mocks.wallet,
      chainId: USDT_BRIDGE.chainId,
    } as EthereumContext;
    await selectBridge();
    await act(async () => mocks.result.setAmount(new BigNumber(10)));
    await act(async () => mocks.result.startReview());
    await act(async () => mocks.result.confirmBridge());
    expect(mocks.switchChainAsync).not.toHaveBeenCalled();
    expect(mocks.result.bridgeError).toMatch(/could not start/);
  });

  it("needs a connected EVM wallet", async () => {
    signIn(accountA, null);
    await selectBridge();
    await act(async () => mocks.result.setAmount(new BigNumber(10)));
    expect(mocks.result.canWalletSend).toBe(false);
    expect(mocks.result.canReview).toBe(false);
  });

  it("allows only amounts wUSDT can represent", async () => {
    await selectBridge();
    await act(async () => mocks.result.setAmount(new BigNumber("1.0000001")));
    expect(mocks.result.amountError).toMatch(/6 decimal places/);
    expect(mocks.result.canReview).toBe(false);
  });

  it("closes the review when the amount changes before anything was sent", async () => {
    await selectBridge();
    await act(async () => mocks.result.setAmount(new BigNumber(10)));
    await act(async () => mocks.result.startReview());
    await act(async () => mocks.result.setAmount(new BigNumber(11)));
    expect(mocks.result.bridgeReview).toBeNull();
    expect(mocks.result.reviewError).toMatch(/cleared/);
  });
});

describe("operation view from the backend issue", () => {
  const view = (patch: Partial<IntentOperation>) =>
    getIntentsOperationView(
      fixtureRecord({
        operationId: fixtureOperationId,
        backend: fixtureOperation(patch),
      }),
      Date.parse("2026-11-13T10:00:02Z")
    );
  const issue = (
    stage: "QUOTE" | "DEPOSIT",
    code:
      | "QUOTE_BELOW_BRIDGE_MINIMUM"
      | "QUOTE_UNDER_REVIEW"
      | "FUNDING_PAUSED"
      | "PROVIDER_UNAVAILABLE",
    userAction: "WAIT" | "NEW_TRANSFER" | "CONTACT_SUPPORT"
  ) => ({ stage, code, userAction, since: null });

  it("shows a ready deposit unchanged without an issue", () => {
    expect(view({})).toEqual({ status: "ready" });
  });

  it("explains a rejected quote with the backend's reason", () => {
    expect(
      view({
        closure: "QUOTE_REJECTED",
        issue: issue("QUOTE", "QUOTE_BELOW_BRIDGE_MINIMUM", "NEW_TRANSFER"),
      })
    ).toEqual({
      status: "rejected",
      reason: expect.stringMatching(/larger amount/),
    });
  });

  it("stops at a review with the operation ID, never resetting to a new quote", () => {
    expect(
      view({
        closure: "QUOTE_REJECTED",
        issue: issue("QUOTE", "QUOTE_UNDER_REVIEW", "CONTACT_SUPPORT"),
      })
    ).toEqual({
      status: "review",
      title: "Deposit under review",
      detail: expect.stringContaining(fixtureOperationId),
    });
  });

  it("hides the pay action on a pause, and notes a waiting issue", () => {
    expect(view({ issue: issue("DEPOSIT", "FUNDING_PAUSED", "WAIT") })).toEqual(
      { status: "paused" }
    );
    expect(
      view({ issue: issue("DEPOSIT", "PROVIDER_UNAVAILABLE", "WAIT") })
    ).toEqual({
      status: "ready",
      note: expect.stringMatching(/temporarily unavailable/),
    });
  });
});
