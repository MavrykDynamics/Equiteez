import { beforeEach, expect, it, vi } from "vitest";

import { fetchAppConfig } from "./appConfig";

const mocks = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("~/lib/apis/rwa/client", () => ({ rwaApi: { get: mocks.get } }));

beforeEach(() => mocks.get.mockReset());

it("reads the wallet providers and ignores the other fields", async () => {
  mocks.get.mockResolvedValue({
    data: {
      walletProviders: ["mavryk_extension", "dynamic"],
      paymentMethods: ["gasless", "mvrk"],
      defaultPaymentMethod: "gasless",
      somethingNew: true,
    },
  });

  await expect(fetchAppConfig()).resolves.toEqual({
    walletProviders: ["mavryk_extension", "dynamic"],
  });
  expect(mocks.get).toHaveBeenCalledWith("/app/config");
});

it("drops providers the app does not know", async () => {
  mocks.get.mockResolvedValue({
    data: { walletProviders: ["dynamic", "future_wallet"] },
  });

  await expect(fetchAppConfig()).resolves.toEqual({
    walletProviders: ["dynamic"],
  });
});

it("leaves the providers undefined when the backend sends none", async () => {
  mocks.get.mockResolvedValue({ data: {} });

  await expect(fetchAppConfig()).resolves.toEqual({
    walletProviders: undefined,
  });
});
