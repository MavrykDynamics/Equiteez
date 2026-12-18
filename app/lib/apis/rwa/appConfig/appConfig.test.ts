import { beforeEach, expect, it, vi } from "vitest";

import { fetchAppConfig } from "./appConfig";

const mocks = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("~/lib/apis/rwa/client", () => ({ rwaApi: { get: mocks.get } }));

beforeEach(() => mocks.get.mockReset());

it("reads the wallet providers and payment methods, ignoring other fields", async () => {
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
    paymentMethods: ["gasless", "mvrk"],
    defaultPaymentMethod: "gasless",
  });
  expect(mocks.get).toHaveBeenCalledWith("/app/config");
});

it("drops providers and payment methods the app does not know", async () => {
  mocks.get.mockResolvedValue({
    data: {
      walletProviders: ["dynamic", "future_wallet"],
      paymentMethods: ["mvrk", "future_method"],
      defaultPaymentMethod: "future_method",
    },
  });

  await expect(fetchAppConfig()).resolves.toEqual({
    walletProviders: ["dynamic"],
    paymentMethods: ["mvrk"],
    defaultPaymentMethod: undefined,
  });
});

it("leaves the fields undefined when the backend sends none", async () => {
  mocks.get.mockResolvedValue({ data: {} });

  await expect(fetchAppConfig()).resolves.toEqual({
    walletProviders: undefined,
    paymentMethods: undefined,
    defaultPaymentMethod: undefined,
  });
});
