// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { BigNumber } from "bignumber.js";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { RelayConfigResult } from "~/lib/apis/rwa/relay/relay.types";
import type { RelayRecord } from "~/lib/relay/relay.storage";
import { useCredits } from "./useCredits";
import {
  formatTopUpAmount,
  getCreditsLabel,
  getOrderGasLabel,
  getTopUpBlockedReason,
  getCreditsBalanceStatus,
  getCreditsSummary,
  getPendingTopUpUnits,
  getTopUpProgress,
  type Credits,
} from "./credits.utils";
import { AddCreditsModal } from "~/templates/AddCreditsModal/AddCreditsModal";
import { AddGasCredits } from "~/templates/AddCreditsModal/AddGasCredits";
import { GasCreditsBlock } from "~/layouts/PageLayout/WalletMenu/GasCreditsBlock";

const mocks = vi.hoisted(() => ({
  wallet: "alice" as string | null,
  scope: "scope-alice" as string | null,
  method: "gasless",
  epoch: 1,
  addCredits: vi.fn(),
  records: [] as RelayRecord[],
  config: vi.fn(),
  credits: vi.fn(),
}));
vi.mock("~/providers/GasPaymentProvider/GasPaymentProvider", () => ({
  useGasPayment: () => ({
    wallet: mocks.wallet,
    scope: mocks.scope,
    method: mocks.method,
  }),
}));
vi.mock("~/providers/WalletProvider/wallet.provider", () => ({
  useWalletContext: () => ({ identity: { epoch: mocks.epoch } }),
}));
vi.mock("~/lib/credits/useAddCredits", () => ({
  useAddCredits: () => mocks.addCredits,
}));
vi.mock("~/providers/RelayProvider/RelayProvider", () => ({
  useRelay: () => ({ records: mocks.records }),
}));
vi.mock("~/providers/UserProvider/user.provider", async () => {
  const { createContext } = await import("react");
  return {
    userContext: createContext({ userTokensBalances: { quote: "999" } }),
  };
});
vi.mock("@remix-run/react", () => ({
  useNavigate: () => vi.fn(),
  Link: ({ children }: { children: ReactNode }) => <a href="/">{children}</a>,
}));
vi.mock("~/icons/info-message.svg?react", () => ({ default: () => <svg /> }));
vi.mock("~/lib/apis/rwa/relay/relay", () => ({
  fetchRelayCredits: (...args: unknown[]) => mocks.credits(...args),
  relayConfigQueryOptions: (scope: string) => ({
    queryKey: ["relay", scope, "config"],
    queryFn: mocks.config,
    retry: false,
    staleTime: 60_000,
  }),
}));
vi.mock("~/lib/organisms/CustomPopup/CustomPopup", () => ({
  default: ({ children, isOpen }: { children: ReactNode; isOpen: boolean }) =>
    isOpen ? <div role="dialog">{children}</div> : null,
}));
const paid: RelayConfigResult = {
  state: "ready",
  config: {
    enabled: true,
    contracts: [],
    gaslessThresholdMumav: "0",
    fee: {
      enabled: true,
      tokenContract: "quote",
      tokenId: 0,
      collector: "collector",
      decimals: 6,
      // A non-default tariff: one Credit costs 1.5 USDT.
      feeSchedule: {
        permitPlaceBuyOrder: "1500000",
        permitPlaceSellOrder: "1500000",
      },
      defaultFeeUnits: "9000000",
      topUpMinUnits: "1",
      topUpMaxUnits: "999999999999",
      freeAllowanceOps: 5,
      entrypoint: "permitAndExecute",
    },
  },
};
const balance: Credits = {
  enabled: true,
  signerAddress: "alice",
  decimals: 6,
  balanceUnits: "9007199254740993123456",
  actionsRemaining: { permitPlaceBuyOrder: 1000, permitPlaceSellOrder: 1000 },
  freeAllowanceRemaining: 3,
  lifetimeToppedUpUnits: "0",
  lifetimeSpentUnits: "0",
};
const off: RelayConfigResult = {
  state: "ready",
  config: { ...paid.config, fee: { enabled: false } },
};
let root: Root;
let host: HTMLDivElement;
let client: QueryClient;
let result: ReturnType<typeof useCredits>;
let second: ReturnType<typeof useCredits>;
function Probe({
  enabled = true,
  both = false,
}: {
  enabled?: boolean;
  both?: boolean;
}) {
  result = useCredits(enabled);
  return both ? <Second /> : <span>{getCreditsLabel(result)}</span>;
}
function Second() {
  second = useCredits();
  return null;
}
const render = async (node: ReactNode = <Probe />) => {
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>{node}</QueryClientProvider>
    );
  });
  for (let i = 0; i < 3; i++)
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
};
(
  globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;
beforeEach(() => {
  vi.clearAllMocks();
  Object.assign(mocks, {
    wallet: "alice",
    scope: "scope-alice",
    method: "gasless",
    epoch: 1,
    records: [],
  });
  mocks.config.mockResolvedValue(paid);
  mocks.credits.mockResolvedValue(balance);
  host = document.createElement("div");
  root = createRoot(host);
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
});
afterEach(() => {
  act(() => root.unmount());
  client.clear();
});

it("shows unknown/loading/error separately, never an empty balance", () => {
  expect(
    getCreditsBalanceStatus({ authenticated: false, isError: false })
  ).toBe("unknown");
  expect(getCreditsBalanceStatus({ authenticated: true, isError: false })).toBe(
    "loading"
  );
  expect(
    getCreditsBalanceStatus({
      authenticated: true,
      isError: true,
      config: paid,
      credits: balance,
    })
  ).toBe("error");
  expect(
    getCreditsBalanceStatus({
      authenticated: true,
      isError: false,
      config: paid,
      credits: { ...balance, decimals: 8 },
    })
  ).toBe("error");
});
it("shows the available Credits", async () => {
  await render();
  expect(result.status).toBe("ready");
  expect(result.credits).toEqual(balance);
  expect(host.textContent).toBe("1,000 Gas Credits");
});
it("fee-off skips protected credit reads and top-up controls", async () => {
  mocks.config.mockResolvedValue(off);
  await render();
  expect(result.status).toBe("free");
  expect(result.canTopUp).toBe(false);
  expect(mocks.credits).not.toHaveBeenCalled();
  expect(host.textContent).toBe("Gas sponsored");
});
it("direct mode skips config and Credits reads", async () => {
  await render(<Probe enabled={false} />);
  expect(mocks.config).not.toHaveBeenCalled();
  expect(mocks.credits).not.toHaveBeenCalled();
});
it("a signed-out wallet skips protected reads", async () => {
  mocks.scope = null;
  mocks.wallet = null;
  await render();
  expect(result.status).toBe("unknown");
  expect(mocks.credits).not.toHaveBeenCalled();
});
it("disabled config is unavailable, not sponsored gas", async () => {
  mocks.config.mockResolvedValue({
    state: "disabled",
    config: off.config,
    reason: "not-found",
  });
  await render();
  expect(result.status).toBe("error");
  expect(mocks.credits).not.toHaveBeenCalled();
});
it("credit errors never expose cached allowance as current", async () => {
  await render();
  mocks.credits.mockRejectedValue(new Error("offline"));
  await act(async () => {
    await client.invalidateQueries({
      queryKey: ["relay", mocks.scope, "credits"],
    });
  });
  await render();
  expect(result.status).toBe("error");
  expect(result.credits).toBeUndefined();
});
it("shares reads and outcome invalidation between header and form", async () => {
  await render(<Probe both />);
  expect(mocks.credits).toHaveBeenCalledTimes(1);
  expect(second.credits).toEqual(result.credits);
  mocks.credits.mockResolvedValue({ ...balance, balanceUnits: "1" });
  await act(async () => {
    await client.invalidateQueries({
      queryKey: ["relay", mocks.scope, "credits"],
    });
  });
  await render(<Probe both />);
  expect(second.credits).toEqual(result.credits);
  expect(result.credits).toMatchObject({ balanceUnits: "1" });
});
it("ignores a late old-wallet response after switching scope", async () => {
  let resolve!: (data: Credits) => void;
  mocks.credits.mockImplementationOnce(
    () =>
      new Promise<Credits>((done) => {
        resolve = done;
      })
  );
  await render();
  expect(result.status).toBe("loading");
  Object.assign(mocks, {
    wallet: "bob",
    scope: "scope-bob",
    epoch: 2,
  });
  mocks.credits.mockResolvedValue({
    ...balance,
    signerAddress: "bob",
    balanceUnits: "7",
  });
  await render();
  await act(async () => resolve(balance));
  await render();
  expect(result.credits).toMatchObject({
    signerAddress: "bob",
    balanceUnits: "7",
  });
});
it("a new wallet session prevents cached allowance reappearing", async () => {
  await render();
  mocks.epoch++;
  mocks.credits.mockImplementation(() => new Promise(() => {}));
  await render();
  expect(result.status).toBe("loading");
  expect(result.credits).toBeUndefined();
});
it("fee config changes isolate the balance and fee-off hides old data", async () => {
  await render();
  mocks.config.mockResolvedValue(off);
  await act(async () => {
    await client.invalidateQueries({
      queryKey: ["relay", mocks.scope, "config"],
    });
  });
  await render();
  expect(result.status).toBe("free");
  expect(result.credits).toBeUndefined();
});
function topUp(status: "pending" | "confirmed" | "failed"): RelayRecord {
  return {
    version: 1,
    scope: "scope-alice",
    id: "top-up",
    contract: "quote",
    createdAt: 0,
    method: "gasless",
    identity: "",
    state: status === "pending" ? "tracking" : "settled",
    posts: 0,
    nextRetryAt: 0,
    minimized: true,
    dismissed: false,
    row: { operationId: "top-up", status, intentKind: "fee_top_up" },
  };
}
it("pending overlays preexisting balance; confirmation stays updating until the next credits read", async () => {
  mocks.records = [topUp("pending")];
  await render();
  expect(result.progress).toBe("pending");
  expect(result.credits).toEqual(balance);
  // Observed after the read above completed.
  mocks.records = [
    { ...topUp("confirmed"), settledObservedAt: Date.now() + 1000 },
  ];
  await render();
  expect(result.progress).toBe("updating");
  mocks.records = [{ ...topUp("confirmed"), settledObservedAt: 1 }];
  mocks.credits.mockResolvedValue({ ...balance, balanceUnits: "0" });
  await act(async () => {
    await client.invalidateQueries({
      queryKey: ["relay", mocks.scope, "credits"],
    });
  });
  await render();
  expect(result.progress).toBeNull();
  expect(result.credits).toMatchObject({ balanceUnits: "0" });
});
it("updating clears once a credits read completes after the confirmation was observed", () => {
  const confirmedAt = Date.parse("2026-10-22T00:02:00Z");
  const confirmed = {
    ...topUp("confirmed"),
    // A server timestamp far ahead of the client must not keep it updating.
    row: { ...topUp("confirmed").row!, updatedAt: "2030-01-01T00:00:00Z" },
    settledObservedAt: confirmedAt,
  };
  expect(getTopUpProgress([confirmed])).toBe("updating");
  expect(getTopUpProgress([confirmed], confirmedAt - 1)).toBe("updating");
  expect(getTopUpProgress([confirmed], confirmedAt + 1)).toBeNull();
  expect(getTopUpProgress([topUp("pending")], confirmedAt + 1)).toBe("pending");
});
it("pending top-up amount comes from the local record or the server intent", () => {
  const local = {
    ...topUp("pending"),
    topUp: {
      amountUnits: "30000000",
      deadline: "2026-10-22T00:02:00Z",
      answered: true,
    },
  };
  const remote = {
    ...topUp("pending"),
    row: { ...topUp("pending").row!, intent: { amountUnits: "3000000" } },
  };
  expect(getPendingTopUpUnits([local])).toBe(30000000n);
  expect(getPendingTopUpUnits([local, remote])).toBe(33000000n);
  // Unknown amount: no partial total.
  expect(getPendingTopUpUnits([local, topUp("pending")])).toBeNull();
  expect(getPendingTopUpUnits([{ ...local, state: "settled" }])).toBeNull();
});
it("formats a top-up as whole Credits, else as the exact USDT amount", () => {
  const fee = paid.config.fee;
  expect(formatTopUpAmount(30000000n, fee)).toBe("20 Gas Credits");
  expect(formatTopUpAmount(1500000n, fee)).toBe("1 Gas Credit");
  expect(formatTopUpAmount(12500000n, fee)).toBe("12.50 USDT");
  expect(formatTopUpAmount(30000000n, off.config.fee)).toBeNull();
});
it("the badge names the amount being added", async () => {
  mocks.records = [
    {
      ...topUp("pending"),
      topUp: {
        amountUnits: "30000000",
        deadline: "2026-10-22T00:02:00Z",
        answered: true,
      },
    },
  ];
  await render();
  expect(result.pendingTopUp).toBe("20 Gas Credits");
  expect(host.textContent).toContain("Adding 20 Gas Credits");
});
it("failed top-ups do not create adding/success state", () => {
  expect(getTopUpProgress([topUp("failed")])).toBeNull();
});
it("names who covers the gas of an order", () => {
  expect(getOrderGasLabel(paid, "permitPlaceBuyOrder")).toBe("1 Gas Credit");
  // Absent from the tariff: free
  expect(getOrderGasLabel(paid, "permitCancelOrders")).toBe("Sponsored");
  expect(getOrderGasLabel(off, "permitPlaceBuyOrder")).toBe("Sponsored");
  // An outage is neither free nor a price
  expect(getOrderGasLabel(undefined, "permitPlaceBuyOrder")).toBe("—");
});
it("explains why Credits cannot be bought", () => {
  const registered = {
    ...paid,
    config: {
      ...paid.config,
      contracts: [
        {
          address: "quote",
          kind: "quote_token" as const,
          permitActions: ["permitUpdateOperators", "permitTransfer"],
        },
      ],
    },
  } as RelayConfigResult;
  expect(getTopUpBlockedReason(registered)).toBeUndefined();
  expect(getTopUpBlockedReason(paid)).toContain("not available yet");
  expect(getTopUpBlockedReason(off)).toContain("don't need Gas Credits");
  expect(getTopUpBlockedReason(undefined)).toContain("temporarily unavailable");
});
const fee = (() => {
  const { fee } = paid.config;
  if (!fee.enabled) throw new Error("Fixture must have fees enabled");
  return fee;
})();
const submitForm = async () => {
  await act(async () => {
    host
      .querySelector("form")!
      .dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  });
};
it("top-up form defaults to 20 Gas Credits priced at the configured tariff", async () => {
  await render(
    <AddCreditsModal
      fee={fee}
      isOpen
      onClose={vi.fn()}
      walletBalance={new BigNumber(999)}
    />
  );
  expect(host.textContent).toContain("Add Gas Credit");
  expect(host.textContent).toContain("Wallet Balance:$999.00");
  expect(host.textContent).toContain(
    "You're authorizing one payment of exactly 30.00 USDT."
  );
});
it("without a submit handler the form ends in Top Up unavailable, never success", async () => {
  const close = vi.fn();
  await render(
    <AddCreditsModal
      fee={fee}
      isOpen
      onClose={close}
      walletBalance={new BigNumber(999)}
    />
  );
  await submitForm();
  expect(host.textContent).toContain("Top Up unavailable");
  expect(host.textContent).not.toContain("Transaction Submitted");
  expect(host.querySelector("input")).toBeNull();
  await act(async () => {
    host.querySelector("button")!.click();
  });
  expect(close).toHaveBeenCalledOnce();
});
it("blocked reason and insufficient balance never call the submit handler", async () => {
  const submit = vi.fn();
  await render(
    <AddCreditsModal
      fee={fee}
      isOpen
      blockedReason="Blocked by plan"
      onClose={vi.fn()}
      onAddCredits={submit}
      walletBalance={new BigNumber(999)}
    />
  );
  expect(host.textContent).toContain("Blocked by plan");
  await render(
    <AddCreditsModal
      fee={fee}
      isOpen
      onClose={vi.fn()}
      onAddCredits={submit}
      walletBalance={new BigNumber(1)}
    />
  );
  expect(host.textContent).toContain("Insufficient wallet balance.");
  await submitForm();
  expect(submit).not.toHaveBeenCalled();
});
it("an accepted top-up shows Transaction Submitted", async () => {
  const submit = vi.fn().mockResolvedValue(undefined);
  await render(
    <AddCreditsModal
      fee={fee}
      isOpen
      onClose={vi.fn()}
      onAddCredits={submit}
      walletBalance={new BigNumber(999)}
    />
  );
  await submitForm();
  expect(submit.mock.calls[0][0]).toEqual({
    amountUnits: "30000000",
    reviewedPriceUnits: "1500000",
  });
  expect(host.textContent).toContain("Transaction Submitted");
});
it("a failed top-up keeps the form and amount for another attempt", async () => {
  const submit = vi
    .fn()
    .mockRejectedValueOnce(
      new Error("Signature request was rejected. No payment was made.")
    )
    .mockResolvedValueOnce(undefined);
  await render(
    <AddCreditsModal
      fee={fee}
      isOpen
      onClose={vi.fn()}
      onAddCredits={submit}
      walletBalance={new BigNumber(999)}
    />
  );
  await submitForm();
  expect(host.querySelector("[role=alert]")?.textContent).toBe(
    "Signature request was rejected. No payment was made."
  );
  expect(host.textContent).toContain(
    "You're authorizing one payment of exactly 30.00 USDT."
  );
  await submitForm();
  expect(submit).toHaveBeenCalledTimes(2);
  expect(host.textContent).toContain("Transaction Submitted");
});
const buttonByText = (text: string) =>
  [...host.querySelectorAll("button")].find((b) => b.textContent === text);
it("badge shows Credit counts at the configured tariff ", async () => {
  const at = (units: string, free = 0) =>
    render(
      <span>
        {getCreditsLabel({
          status: "ready",
          progress: null,
          summary: getCreditsSummary(
            {
              ...balance,
              balanceUnits: units,
              actionsRemaining: {},
              freeAllowanceRemaining: free,
            },
            fee
          ),
        })}
      </span>
    );
  await at("30750000");
  expect(host.textContent).toBe("20 Gas Credits");
  await at("3000000");
  expect(host.textContent).toBe("2 Gas Credits");
  await at("1500000");
  expect(host.textContent).toBe("1 Gas Credit");
  await at("1499999");
  expect(host.textContent).toBe("0 Gas Credits");
  await at("0", 5);
  expect(host.textContent).toBe("5 Free Gas Credits");
});
it("free allowance is counted once and buy/sell counts are never summed", () => {
  // Backend example: 3 USDT, 1 USDT tariff, 2 free → 5 available in total.
  const oneUsdt = {
    ...fee,
    feeSchedule: {
      permitPlaceBuyOrder: "1000000",
      permitPlaceSellOrder: "1000000",
    },
  };
  const summary = getCreditsSummary(
    {
      ...balance,
      balanceUnits: "3000000",
      actionsRemaining: { permitPlaceBuyOrder: 5, permitPlaceSellOrder: 5 },
      freeAllowanceRemaining: 2,
    },
    oneUsdt
  );
  expect(summary).toMatchObject({ available: 5, paid: 3, free: 2 });
  expect(summary?.balance.toFixed()).toBe("3");
});
it("different buy/sell prices show the prepaid balance instead of Credits", async () => {
  const split = {
    ...fee,
    feeSchedule: {
      permitPlaceBuyOrder: "1000000",
      permitPlaceSellOrder: "2000000",
    },
  };
  await render(
    <span>
      {getCreditsLabel({
        status: "ready",
        progress: null,
        summary: getCreditsSummary(
          { ...balance, balanceUnits: "3500000" },
          split
        ),
      })}
    </span>
  );
  expect(host.textContent).toBe("3.50 USDT");
});
it("a 0.50 USDT tariff prices 20 Credits at 10 USDT and disables out-of-bounds presets", async () => {
  await render(
    <AddCreditsModal
      fee={{
        ...fee,
        feeSchedule: {
          permitPlaceBuyOrder: "500000",
          permitPlaceSellOrder: "500000",
        },
        topUpMinUnits: "5000000",
        topUpMaxUnits: "20000000",
      }}
      isOpen
      onClose={vi.fn()}
      walletBalance={new BigNumber(999)}
    />
  );
  expect(host.textContent).toContain(
    "You're authorizing one payment of exactly 10.00 USDT."
  );
  const radios = [
    ...host.querySelectorAll<HTMLInputElement>("input[type=radio]"),
  ];
  // 5 Credits = 2.50 USDT is below the 5 USDT minimum; 50 = 25 USDT is above 20.
  expect(radios.map((radio) => radio.disabled)).toEqual([
    true,
    false,
    true,
    false,
  ]);
  expect(
    host
      .querySelector("input[aria-label='Custom amount in USDT']")
      ?.getAttribute("placeholder")
  ).toBe("$5.00-20.00");
});

it("the wallet block shows the balance and opens Add Credits", async () => {
  const add = vi.fn();
  await render(<GasCreditsBlock onAddCredits={add} />);
  expect(host.textContent).toContain("1,000 Gas Credits");
  await act(async () => buttonByText("Add Credits")!.click());
  expect(add).toHaveBeenCalledOnce();
});
it("the wallet block is hidden, and reads nothing, when MVRK pays", async () => {
  mocks.method = "mvrk";
  await render(<GasCreditsBlock onAddCredits={vi.fn()} />);
  expect(host.innerHTML).toBe("");
  expect(mocks.config).not.toHaveBeenCalled();
});
it("the connected modal reads nothing until it is opened", async () => {
  await render(<AddGasCredits isOpen={false} onClose={vi.fn()} />);
  expect(mocks.config).not.toHaveBeenCalled();
});
it("the connected modal buys at the live tariff", async () => {
  mocks.config.mockResolvedValue({
    ...paid,
    config: {
      ...paid.config,
      contracts: [
        {
          address: "quote",
          kind: "quote_token",
          permitActions: ["permitTransfer"],
        },
      ],
    },
  });
  mocks.addCredits.mockResolvedValue(undefined);
  await render(<AddGasCredits isOpen onClose={vi.fn()} />);
  expect(host.textContent).toContain("Wallet Balance:$999.00");
  await submitForm();
  expect(mocks.addCredits).toHaveBeenCalledWith({
    amountUnits: "30000000",
    reviewedPriceUnits: "1500000",
  });
  expect(host.textContent).toContain("Transaction Submitted");
});
it("the connected modal offers no payment while gas is sponsored", async () => {
  mocks.config.mockResolvedValue(off);
  await render(<AddGasCredits isOpen onClose={vi.fn()} />);
  expect(host.textContent).toContain("Top Up unavailable");
  expect(host.textContent).toContain("don't need Gas Credits");
  expect(host.querySelector("form")).toBeNull();
});
