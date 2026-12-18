// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AxiosError, AxiosHeaders } from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GasPaymentProvider, useGasPayment } from "./GasPaymentProvider";

const mocks = vi.hoisted(() => ({
  wallet: "alice",
  authWallet: "alice" as string | null,
  toolkits: 0,
  config: vi.fn(),
  get: vi.fn(),
  put: vi.fn(),
}));
vi.mock("~/lib/apis/rwa/config", () => ({ rwaApiUrl: "https://api.test/v1/" }));
vi.mock("~/lib/apis/rwa/client", () => ({
  rwaApi: {
    get: (url: string, options?: unknown) =>
      url === "/app/config" ? mocks.config() : mocks.get(url, options),
    put: mocks.put,
  },
}));
vi.mock("~/providers/AuthProvider/auth.provider", () => ({
  useAuthContext: () => ({
    authenticatedWalletAddress: mocks.authWallet,
    isAuthenticated: Boolean(mocks.authWallet),
    isAuthLoading: false,
  }),
}));
vi.mock("~/providers/UserProvider/user.provider", () => ({
  useUserContext: () => ({ userAddress: mocks.wallet }),
}));
vi.mock("~/providers/WalletProvider/wallet.provider", () => {
  const getToolkit = () => {
    mocks.toolkits += 1;
    return { rpc: { getRpcUrl: () => "rpc" } };
  };
  return {
    useWalletContext: () => ({
      identity: { address: mocks.wallet, chainId: "chain", epoch: 1 },
      getToolkit,
    }),
  };
});

type Stored = { payment_method: "gasless" | "mvrk"; version: number };
let server: Record<string, Stored>;
const body = (stored: Stored) => ({
  ...stored,
  source: stored.version ? "saved" : "default",
  updated_at: stored.version ? "2026-12-17T10:00:00Z" : null,
});
const httpError = (status: number) => {
  const headers = new AxiosHeaders();
  return new AxiosError("failed", undefined, { headers }, undefined, {
    status,
    statusText: "",
    data: {},
    headers,
    config: { headers },
  });
};

let payment: ReturnType<typeof useGasPayment>;
function Probe() {
  payment = useGasPayment();
  return <span>{payment.method ?? "unknown"}</span>;
}
let root: Root;
let client: QueryClient;
const tree = () => (
  <QueryClientProvider client={client}>
    <GasPaymentProvider>
      <Probe />
    </GasPaymentProvider>
  </QueryClientProvider>
);
const render = async () => {
  await act(async () => root.render(tree()));
  for (let i = 0; i < 4; i += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
  }
};

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  mocks.wallet = "alice";
  mocks.authWallet = "alice";
  mocks.toolkits = 0;
  server = {};
  mocks.config.mockReset().mockResolvedValue({
    data: {
      paymentMethods: ["gasless", "mvrk"],
      defaultPaymentMethod: "gasless",
    },
  });
  mocks.get.mockReset().mockImplementation(async (url: string) => ({
    data: body(
      server[decodeURIComponent(url.split("/")[2])] ?? {
        payment_method: "gasless",
        version: 0,
      }
    ),
  }));
  mocks.put
    .mockReset()
    .mockImplementation(
      async (
        url: string,
        input: {
          payment_method: Stored["payment_method"];
          expected_version: number;
        }
      ) => {
        const wallet = decodeURIComponent(url.split("/")[2]);
        server[wallet] = {
          payment_method: input.payment_method,
          version: input.expected_version + 1,
        };
        return { data: body(server[wallet]) };
      }
    );
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  root = createRoot(document.createElement("div"));
});
afterEach(async () => {
  await act(async () => root.unmount());
  client.clear();
});

describe("payment method", () => {
  it.each([
    ["gasless", "gasless"],
    ["mvrk", "mvrk"],
    [undefined, "gasless"],
  ] as const)(
    "is %s from the config's default (%s)",
    async (defaultPaymentMethod, expected) => {
      mocks.config.mockResolvedValue({ data: { defaultPaymentMethod } });
      await render();
      expect(payment.method).toBe(expected);
    }
  );

  it("is gasless when the config cannot be read", async () => {
    mocks.config.mockRejectedValue(new Error("offline"));
    await render();
    expect(payment.method).toBe("gasless");
    expect(payment.isGaslessOffered).toBe(true);
  });

  it("is unknown while the config loads, and during SSR", async () => {
    expect(renderToString(tree())).toContain("unknown");
    mocks.config.mockReturnValue(new Promise(() => {}));
    await render();
    expect(payment.method).toBeNull();
    expect(payment.isLoading).toBe(true);
  });

  it("asks nothing about the preference where MVRK pays", async () => {
    mocks.config.mockResolvedValue({
      data: { paymentMethods: ["mvrk"], defaultPaymentMethod: "mvrk" },
    });
    await render();
    expect(payment.isGaslessOffered).toBe(false);
    expect(mocks.get).not.toHaveBeenCalled();
  });

  it("keeps following gasless actions where it is still offered", async () => {
    mocks.config.mockResolvedValue({
      data: {
        paymentMethods: ["gasless", "mvrk"],
        defaultPaymentMethod: "mvrk",
      },
    });
    await render();
    expect(payment.method).toBe("mvrk");
    expect(payment.isGaslessOffered).toBe(true);
  });

  it("keeps one toolkit per connected wallet", async () => {
    await render();
    await render();
    expect(mocks.toolkits).toBe(1);
  });
});

describe("saved preference", () => {
  it("leaves a gasless preference alone", async () => {
    await render();
    expect(mocks.get).toHaveBeenCalledWith(
      "/wallets/alice/payment-preference",
      expect.anything()
    );
    expect(mocks.put).not.toHaveBeenCalled();
  });

  it("sets an MVRK preference to gasless, once", async () => {
    server.alice = { payment_method: "mvrk", version: 3 };
    await render();
    await render();
    expect(mocks.put).toHaveBeenCalledOnce();
    expect(mocks.put).toHaveBeenCalledWith(
      "/wallets/alice/payment-preference",
      { payment_method: "gasless", expected_version: 3 },
      expect.anything()
    );
    expect(server.alice.payment_method).toBe("gasless");
  });

  it("does not retry a refused write in a loop", async () => {
    server.alice = { payment_method: "mvrk", version: 3 };
    mocks.put.mockRejectedValue(httpError(503));
    await render();
    await render();
    expect(mocks.put).toHaveBeenCalledOnce();
    expect(payment.method).toBe("gasless");
  });

  it("reads again after a conflict and writes the new version", async () => {
    server.alice = { payment_method: "mvrk", version: 3 };
    mocks.put.mockImplementationOnce(async () => {
      server.alice = { payment_method: "mvrk", version: 4 };
      throw httpError(409);
    });
    await render();
    expect(mocks.put).toHaveBeenCalledTimes(2);
    expect(mocks.put.mock.lastCall?.[1]).toEqual({
      payment_method: "gasless",
      expected_version: 4,
    });
  });

  it("reads nothing without a matching wallet session", async () => {
    mocks.authWallet = "bob";
    await render();
    expect(mocks.get).not.toHaveBeenCalled();
    expect(payment.scope).toBeNull();
    expect(payment.method).toBe("gasless");
  });
});
