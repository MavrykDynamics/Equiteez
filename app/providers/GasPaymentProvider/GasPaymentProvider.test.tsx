// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GasPaymentProvider, useGasPayment } from "./GasPaymentProvider";

const mocks = vi.hoisted(() => ({
  wallet: "alice",
  authWallet: "alice" as string | null,
  toolkits: 0,
  config: vi.fn(),
}));
vi.mock("~/lib/apis/rwa/config", () => ({ rwaApiUrl: "https://api.test/v1/" }));
vi.mock("~/lib/apis/rwa/client", () => ({
  rwaApi: {
    get: (url: string) =>
      url === "/app/config" ? mocks.config() : Promise.reject(new Error(url)),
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
  mocks.config.mockReset().mockResolvedValue({
    data: {
      paymentMethods: ["gasless", "mvrk"],
      defaultPaymentMethod: "gasless",
    },
  });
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

  it("offers no gasless where only MVRK pays", async () => {
    mocks.config.mockResolvedValue({
      data: { paymentMethods: ["mvrk"], defaultPaymentMethod: "mvrk" },
    });
    await render();
    expect(payment.isGaslessOffered).toBe(false);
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

describe("wallet", () => {
  it("has no relay scope without a matching wallet session", async () => {
    mocks.authWallet = "bob";
    await render();
    expect(payment.scope).toBeNull();
    expect(payment.method).toBe("gasless");
  });
});
