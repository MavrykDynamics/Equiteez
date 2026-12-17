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
      identity: {
        address: mocks.wallet,
        chainId: "chain",
        epoch: mocks.wallet === "alice" ? 1 : 2,
      },
      getToolkit,
    }),
  };
});

type Stored = { payment_method: "gasless" | "mvrk"; version: number };
let server: Record<string, Stored>;
const body = (stored: Stored) => ({
  ...stored,
  source: stored.version ? "saved" : "default",
  updated_at: stored.version ? "2026-10-26T10:00:00Z" : null,
});
const httpError = (status?: number, data?: unknown) => {
  const headers = new AxiosHeaders();
  return new AxiosError(
    "failed",
    status ? undefined : "ECONNABORTED",
    { headers },
    undefined,
    status
      ? { status, statusText: "", data, headers, config: { headers } }
      : undefined
  );
};
const walletOf = (url: string) => decodeURIComponent(url.split("/")[2]);

let payment: ReturnType<typeof useGasPayment>;
function Probe() {
  payment = useGasPayment();
  return <span>{payment.method ?? "unknown"}</span>;
}
let root: Root;
let container: HTMLDivElement;
let client: QueryClient;
const tree = () => (
  <QueryClientProvider client={client}>
    <GasPaymentProvider>
      <Probe />
    </GasPaymentProvider>
  </QueryClientProvider>
);
// Two requests in a row (config, then preference), each settling in a render
const flush = async () => {
  for (let i = 0; i < 3; i += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
  }
};
async function render() {
  await act(async () => {
    root.render(tree());
  });
  await flush();
}
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  mocks.wallet = "alice";
  mocks.authWallet = "alice";
  mocks.toolkits = 0;
  mocks.config.mockReset().mockResolvedValue({
    data: { paymentMethods: ["gasless", "mvrk"] },
  });
  server = {};
  mocks.get.mockReset().mockImplementation(async (url: string) => ({
    data: body(
      server[walletOf(url)] ?? { payment_method: "gasless", version: 0 }
    ),
  }));
  mocks.put.mockReset().mockImplementation(
    async (
      url: string,
      input: {
        payment_method: Stored["payment_method"];
        expected_version: number;
      }
    ) => {
      const wallet = walletOf(url);
      const current = server[wallet] ?? {
        payment_method: "gasless",
        version: 0,
      };
      if (current.version !== input.expected_version)
        throw httpError(409, { code: "PAYMENT_PREFERENCE_CONFLICT" });
      if (current.payment_method !== input.payment_method)
        server[wallet] = {
          payment_method: input.payment_method,
          version: current.version + 1,
        };
      return { data: body(server[wallet] ?? current) };
    }
  );
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  container = document.createElement("div");
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  client.clear();
  vi.restoreAllMocks();
});
describe("payment preference", () => {
  it("uses the server default", async () => {
    await render();
    expect(payment.method).toBe("gasless");
    expect(payment.canChoose).toBe(true);
    expect(payment.isLoading).toBe(false);
    expect(mocks.get).toHaveBeenCalledWith(
      "/wallets/alice/payment-preference",
      expect.anything()
    );
  });
  it("is unknown during SSR, without requests", () => {
    expect(renderToString(tree())).toContain("unknown");
    expect(mocks.get).not.toHaveBeenCalled();
  });
  it("does not read the preference without a matching wallet JWT", async () => {
    mocks.authWallet = "bob";
    await render();
    expect(mocks.get).not.toHaveBeenCalled();
    expect(payment.method).toBeNull();
    expect(payment.scope).toBeNull();
  });
  it("saves with expected_version and updates the active method", async () => {
    await render();
    await act(async () => {
      expect(await payment.save("mvrk")).toBe(true);
    });
    expect(mocks.put).toHaveBeenCalledWith(
      "/wallets/alice/payment-preference",
      { payment_method: "mvrk", expected_version: 0 },
      expect.anything()
    );
    expect(payment.method).toBe("mvrk");
    expect(container.textContent).toBe("mvrk");
  });
  it("sends one PUT for a double click in the same render", async () => {
    await render();
    await act(async () => {
      const results = await Promise.all([
        payment.save("mvrk"),
        payment.save("mvrk"),
      ]);
      expect(results).toEqual([true, false]);
    });
    expect(mocks.put).toHaveBeenCalledTimes(1);
    expect(payment.error).toBeNull();
    expect(payment.isSaving).toBe(false);
  });
  it("isolates wallets", async () => {
    server.alice = { payment_method: "mvrk", version: 2 };
    await render();
    expect(payment.method).toBe("mvrk");
    mocks.wallet = mocks.authWallet = "bob";
    await render();
    expect(payment.method).toBe("gasless");
    mocks.wallet = mocks.authWallet = "alice";
    await render();
    expect(payment.method).toBe("mvrk");
  });
  it("reloads on conflict and does not overwrite another device", async () => {
    await render();
    server.alice = { payment_method: "mvrk", version: 1 };
    await act(async () => {
      expect(await payment.save("gasless")).toBe(false);
    });
    expect(mocks.put).toHaveBeenCalledTimes(1);
    expect(payment.method).toBe("mvrk");
    expect(payment.error).toContain("another device");
  });
  it("recovers a committed write after a timeout with GET", async () => {
    await render();
    mocks.put.mockImplementationOnce(async () => {
      server.alice = { payment_method: "mvrk", version: 1 };
      throw httpError();
    });
    await act(async () => {
      expect(await payment.save("mvrk")).toBe(true);
    });
    expect(mocks.put).toHaveBeenCalledTimes(1);
    expect(payment.method).toBe("mvrk");
    expect(payment.error).toBeNull();
  });
  it("reports an unconfirmed write after a timeout", async () => {
    await render();
    mocks.put.mockRejectedValueOnce(httpError());
    await act(async () => {
      expect(await payment.save("mvrk")).toBe(false);
    });
    expect(payment.method).toBe("gasless");
    expect(payment.error).toContain("could not be confirmed");
  });
  it("keeps the active choice when Save is unavailable", async () => {
    server.alice = { payment_method: "mvrk", version: 1 };
    await render();
    mocks.put.mockRejectedValueOnce(httpError(503));
    await act(async () => {
      expect(await payment.save("gasless")).toBe(false);
    });
    expect(payment.method).toBe("mvrk");
    expect(payment.error).toContain("temporarily unavailable");
  });
  it("does not fabricate a default when loading fails", async () => {
    mocks.get.mockRejectedValue(httpError(503));
    await render();
    expect(payment.method).toBeNull();
    expect(payment.error).toContain("could not be loaded");
    expect(payment.hasLoadError).toBe(true);
    await act(async () => {
      expect(await payment.save("mvrk")).toBe(false);
    });
    expect(mocks.put).not.toHaveBeenCalled();
  });
  it("keeps one toolkit per connected wallet", async () => {
    await render();
    await render();
    expect(mocks.toolkits).toBe(1);
  });
});

describe("what the environment offers", () => {
  it.each([[["mvrk"]], [undefined], [["something-new"]]])(
    "is MVRK without asking for a preference when the methods are %s",
    async (paymentMethods) => {
      mocks.config.mockResolvedValue({ data: { paymentMethods } });
      await render();
      expect(payment.method).toBe("mvrk");
      expect(payment.isGaslessOffered).toBe(false);
      expect(payment.canChoose).toBe(false);
      expect(mocks.get).not.toHaveBeenCalled();
    }
  );
  it("offers no choice when gasless is the only method", async () => {
    mocks.config.mockResolvedValue({ data: { paymentMethods: ["gasless"] } });
    await render();
    expect(payment.method).toBe("gasless");
    expect(payment.canChoose).toBe(false);
  });
  it("is unknown until the config arrives", async () => {
    mocks.config.mockReturnValue(new Promise(() => {}));
    await render();
    expect(payment.method).toBeNull();
    expect(payment.isLoading).toBe(true);
  });
  it("follows the saved choice when the config fails", async () => {
    mocks.config.mockRejectedValue(new Error("offline"));
    server.alice = { payment_method: "mvrk", version: 1 };
    await render();
    expect(payment.method).toBe("mvrk");
    expect(payment.canChoose).toBe(true);
  });
});
