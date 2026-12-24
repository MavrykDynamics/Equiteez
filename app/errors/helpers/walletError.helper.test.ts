import {
  Estimate,
  MavrykOperationError,
  type MavrykToolkit,
} from "@mavrykdynamics/taquito";
import { describe, expect, it, vi } from "vitest";

import {
  estimateBatchOperation,
  getInsufficientMvrk,
} from "./walletError.helper";

describe("batch fee estimation", () => {
  it("keeps the suggested operation fee separate from storage-inclusive total cost", async () => {
    const estimates = [
      new Estimate(10_001, 3, 120, 250),
      new Estimate(20_000, 0, 80, 250),
    ];
    const toolkit = {
      estimate: { batch: vi.fn().mockResolvedValue(estimates) },
    } as unknown as MavrykToolkit;
    const result = await estimateBatchOperation(toolkit, []);

    expect(result.error).toBeUndefined();
    expect(result.totalSuggestedFeeMutez).toBe(444);
    expect(result.totalCost).toBe(1154);
    expect(result.totalCost).toBe(
      estimates.reduce((total, estimate) => total + estimate.totalCost, 0)
    );
  });
});

// The node's answer when an email wallet cannot pay an order's storage burn
const lowBalanceError = (contract: string) =>
  new MavrykOperationError(
    [
      {
        kind: "temporary",
        id: "proto.002-PtBoreas.contract.cannot_pay_storage_fee",
      },
      {
        kind: "temporary",
        id: "proto.002-PtBoreas.contract.balance_too_low",
        contract,
        balance: "25513",
        amount: "53250",
      },
      { kind: "temporary", id: "proto.002-PtBoreas.mav.subtraction_underflow" },
    ] as unknown as MavrykOperationError["errors"],
    "(temporary) proto.002-PtBoreas.mav.subtraction_underflow",
    []
  );

describe("insufficient MVRK", () => {
  it("reads the balance and the amount needed from balance_too_low", () => {
    expect(getInsufficientMvrk(lowBalanceError("mv1Owner"))).toEqual({
      balanceMumav: "25513",
      requiredMumav: "53250",
    });
  });

  it("ignores a contract's balance and other errors", () => {
    expect(getInsufficientMvrk(lowBalanceError("KT1Contract"))).toBeUndefined();
    expect(getInsufficientMvrk(new Error("boom"))).toBeUndefined();
  });

  it("is carried on a failed batch estimate", async () => {
    const toolkit = {
      estimate: {
        batch: vi.fn().mockRejectedValue(lowBalanceError("mv1Owner")),
      },
    } as unknown as MavrykToolkit;
    const result = await estimateBatchOperation(toolkit, []);

    expect(result.error).toBeDefined();
    expect(result.insufficientMvrk).toEqual({
      balanceMumav: "25513",
      requiredMumav: "53250",
    });
  });
});
