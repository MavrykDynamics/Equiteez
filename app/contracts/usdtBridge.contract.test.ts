import { beforeEach, describe, expect, it, vi } from "vitest";
import { BigNumber } from "bignumber.js";
import {
  encodeFunctionData,
  hexToString,
  parseGwei,
  type Address,
  type Hash,
} from "viem";
import { createConfig, http } from "wagmi";
import { arbitrumSepolia } from "wagmi/chains";

import { USDT_BRIDGE } from "~/consts/usdtBridge";
import {
  BridgeConfirmationError,
  buildUsdtWrapCall,
  confirmUsdtBridgeTransaction,
  executeUsdtBridge,
  getUsdtBridgeAmountError,
  type UsdtBridgeProgress,
} from "./usdtBridge.contract";

const actions = vi.hoisted(() => ({
  estimateFeesPerGas: vi.fn(),
  getTransactionConfirmations: vi.fn(),
  readContract: vi.fn(),
  simulateContract: vi.fn(),
  writeContract: vi.fn(),
  waitForTransactionReceipt: vi.fn(),
}));
vi.mock("wagmi/actions", () => actions);

const config = createConfig({
  chains: [arbitrumSepolia],
  transports: { [arbitrumSepolia.id]: http() },
});
const account: Address = "0x1111111111111111111111111111111111111111";
const recipient = "mv19MAVgCDwzuNMWprbHrUZhznoH8n9NWGWt";
const hash: Hash = `0x${"1".repeat(64)}`;
const amount = new BigNumber("1.234567");
const rawAmount = 1234567000000000000n;
const assertWallets = vi.fn(async () => {});
const progress = vi.fn<(progress: UsdtBridgeProgress) => void>();

function mockBalances(balance: bigint, allowance: bigint, decimals = 18) {
  actions.readContract.mockImplementation(
    async (_config: unknown, { functionName }: { functionName: string }) => {
      if (functionName === "balanceOf") return balance;
      if (functionName === "allowance") return allowance;
      if (functionName === "decimals") return decimals;
      throw new Error(`Unexpected read: ${functionName}`);
    }
  );
}

function execute() {
  return executeUsdtBridge({
    config,
    account,
    amount,
    recipient,
    assertWallets,
    onProgress: progress,
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  mockBalances(rawAmount * 10n, 0n);
  actions.simulateContract.mockImplementation(
    async (_config: unknown, request: unknown) => ({ request, result: true })
  );
  actions.writeContract.mockResolvedValue(hash);
  actions.estimateFeesPerGas.mockResolvedValue({
    maxFeePerGas: parseGwei("0.02"),
    maxPriorityFeePerGas: 0n,
  });
  actions.getTransactionConfirmations.mockResolvedValue(3n);
  actions.waitForTransactionReceipt.mockResolvedValue({
    status: "success",
    transactionHash: hash,
  });
});

describe("USDT bridge amount and deployed call", () => {
  it("encodes the deployed selector, exact 18-decimal amount, and UTF-8 Mavryk recipient", () => {
    const call = buildUsdtWrapCall(amount, ` ${recipient} `);
    // The wrapped bridge and USDT of app/consts/bridgeAllowlist.basenet.json.
    expect(call.address).toBe("0xB9ACe3a710373220164C1b0109D58610e1299F0E");
    expect(call.args[0]).toBe("0x2f09069da0f963b57369af44bbe1cd9f30a41728");
    expect(call.args[1]).toBe(rawAmount);
    expect(hexToString(call.args[2])).toBe(recipient);
    expect(encodeFunctionData(call).slice(0, 10)).toBe("0xeb093ee8");
  });

  it("preserves large amounts and the smallest Mavryk-representable amount", () => {
    expect(
      buildUsdtWrapCall(new BigNumber("9999999999999.123456"), recipient)
        .args[1]
    ).toBe(9999999999999123456000000000000n);
    expect(
      buildUsdtWrapCall(new BigNumber("0.000001"), recipient).args[1]
    ).toBe(1000000000000n);
  });

  it.each([
    undefined,
    "0",
    "-1",
    "NaN",
    "Infinity",
    "0.0000001",
    "1.2345678",
    "1e80",
  ])("rejects unrepresentable amount %s", (value) => {
    expect(
      getUsdtBridgeAmountError(
        value === undefined ? undefined : new BigNumber(value)
      )
    ).not.toBeNull();
  });

  it.each([
    "",
    account,
    "mv19MAVgCDwzuNMWprbHrUZhznoH8n9NWGWx",
    USDT_BRIDGE.destinationToken.address,
  ])("rejects invalid wallet recipient %s", (destination) => {
    expect(() => buildUsdtWrapCall(amount, destination)).toThrow(
      "valid Mavryk wallet"
    );
  });
});

describe("USDT approval and lock execution", () => {
  it("confirms exact approval before locking, and never sends native currency", async () => {
    await execute();
    const requests = actions.writeContract.mock.calls.map(
      ([, request]) => request
    );
    expect(requests.map((request) => request.functionName)).toEqual([
      "approve",
      "wrapToken",
    ]);
    expect(requests[0].args).toEqual([USDT_BRIDGE.address, rawAmount]);
    expect(requests[1].args).toEqual(buildUsdtWrapCall(amount, recipient).args);
    expect(
      requests.every(
        (request) =>
          request.value === undefined &&
          request.chainId === arbitrumSepolia.id &&
          request.account === account
      )
    ).toBe(true);
    expect(
      actions.waitForTransactionReceipt.mock.invocationCallOrder[0]
    ).toBeLessThan(actions.writeContract.mock.invocationCallOrder[1]);
    expect(progress).toHaveBeenLastCalledWith({
      step: "lock",
      status: "confirmed",
      hash,
      confirmations: 3,
    });
  });

  it("never reports negative confirmations when the cached head lags the receipt", async () => {
    mockBalances(rawAmount, rawAmount);
    // Arbitrum: the cached block number is behind the transaction's block.
    actions.getTransactionConfirmations
      .mockResolvedValueOnce(-15n)
      .mockResolvedValueOnce(0n)
      .mockResolvedValue(3n);
    await execute();
    const counts = progress.mock.calls
      .map(([item]) => item.confirmations)
      .filter((value): value is number => value !== undefined);
    expect(counts.every((value) => value >= 0)).toBe(true);
    expect(counts.filter((value) => value > 0)).toEqual(
      [...counts.filter((value) => value > 0)].sort((a, b) => a - b)
    );
    expect(progress).toHaveBeenLastCalledWith(
      expect.objectContaining({ status: "confirmed", confirmations: 3 })
    );
  });

  it("reuses sufficient allowance", async () => {
    mockBalances(rawAmount, rawAmount);
    await execute();
    expect(actions.writeContract).toHaveBeenCalledTimes(1);
    expect(actions.writeContract.mock.calls[0][1].functionName).toBe(
      "wrapToken"
    );
  });

  it("resets insufficient nonzero allowance before exact USDT approval", async () => {
    mockBalances(rawAmount, 1n);
    await execute();
    expect(
      actions.writeContract.mock.calls.map(([, request]) => request.args[1])
    ).toEqual([0n, rawAmount, rawAmount]);
    expect(actions.waitForTransactionReceipt).toHaveBeenCalledTimes(3);
  });

  it("stops on a reverted approval", async () => {
    actions.waitForTransactionReceipt.mockResolvedValueOnce({
      status: "reverted",
      transactionHash: hash,
    });
    await expect(execute()).rejects.toThrow("approval reverted");
    expect(actions.writeContract).toHaveBeenCalledTimes(1);
  });

  it("does not report a reverted lock as submitted", async () => {
    mockBalances(rawAmount, rawAmount);
    actions.waitForTransactionReceipt.mockResolvedValueOnce({
      status: "reverted",
      transactionHash: hash,
    });
    await expect(execute()).rejects.toThrow("lock transaction reverted");
    expect(progress).not.toHaveBeenCalledWith(
      expect.objectContaining({ status: "confirmed" })
    );
  });

  it("stops when the wallet changes after simulation", async () => {
    mockBalances(rawAmount, rawAmount);
    assertWallets
      .mockResolvedValueOnce()
      .mockResolvedValueOnce()
      .mockRejectedValueOnce(new Error("Wrong network"));
    await expect(execute()).rejects.toThrow("Wrong network");
    expect(actions.writeContract).not.toHaveBeenCalled();
  });

  it("does not lock after the user declines approval", async () => {
    actions.writeContract.mockRejectedValueOnce(new Error("User rejected"));
    await expect(execute()).rejects.toThrow("User rejected");
    expect(actions.writeContract).toHaveBeenCalledTimes(1);
    expect(actions.waitForTransactionReceipt).not.toHaveBeenCalled();
  });

  it("checks the live balance and decimals before signing", async () => {
    mockBalances(rawAmount - 1n, 0n);
    await expect(execute()).rejects.toThrow("Insufficient USDT balance");
    mockBalances(rawAmount, 0n, 6);
    await expect(execute()).rejects.toThrow("decimals do not match");
    expect(actions.writeContract).not.toHaveBeenCalled();
  });

  it("rejects a token or bridge returning false", async () => {
    actions.simulateContract.mockResolvedValueOnce({ result: false });
    await expect(execute()).rejects.toThrow("refused USDT approval");
    expect(actions.writeContract).not.toHaveBeenCalled();
  });
});

describe("receipt recovery", () => {
  const pending = { step: "lock", status: "confirming", hash } as const;

  it.each([
    ["approve", 1],
    ["lock", 3],
  ] as const)(
    "tracks %s until %i confirmations",
    async (step, requiredConfirmations) => {
      actions.getTransactionConfirmations
        .mockResolvedValueOnce(1n)
        .mockResolvedValueOnce(2n)
        .mockResolvedValueOnce(3n);
      await confirmUsdtBridgeTransaction(
        config,
        { ...pending, step },
        progress
      );
      expect(
        progress.mock.calls.map(([value]) => [
          value.status,
          value.confirmations,
        ])
      ).toEqual(
        requiredConfirmations === 1
          ? [
              ["confirming", 1],
              ["confirmed", 1],
            ]
          : [
              ["confirming", 1],
              ["confirming", 2],
              ["confirming", 3],
              ["confirmed", 3],
            ]
      );
      expect(
        actions.waitForTransactionReceipt.mock.calls.map(
          ([, options]) => options.confirmations
        )
      ).toEqual(requiredConfirmations === 1 ? [1] : [1, 2, 3]);
      expect(
        actions.waitForTransactionReceipt.mock.calls.every(
          ([, options]) => options.pollingInterval === 4_000
        )
      ).toBe(true);
    }
  );

  it("caps an already-confirmed lock at the required count", async () => {
    actions.getTransactionConfirmations.mockResolvedValueOnce(10n);
    await confirmUsdtBridgeTransaction(config, pending, progress);
    expect(actions.waitForTransactionReceipt).toHaveBeenCalledTimes(1);
    expect(progress).toHaveBeenLastCalledWith({
      ...pending,
      status: "confirmed",
      confirmations: 3,
    });
  });

  it("keeps a failed confirmation-count lookup recoverable", async () => {
    actions.getTransactionConfirmations.mockRejectedValueOnce(
      new Error("RPC unavailable")
    );
    await expect(
      confirmUsdtBridgeTransaction(config, pending, progress)
    ).rejects.toBeInstanceOf(BridgeConfirmationError);
    expect(progress).not.toHaveBeenCalledWith(
      expect.objectContaining({ status: "confirmed" })
    );
  });

  it("retains an unknown confirmation for checking instead of resending", async () => {
    actions.waitForTransactionReceipt.mockRejectedValueOnce(
      new Error("RPC timeout")
    );
    await expect(
      confirmUsdtBridgeTransaction(config, pending, progress)
    ).rejects.toBeInstanceOf(BridgeConfirmationError);
    await confirmUsdtBridgeTransaction(config, pending, progress);
    expect(actions.writeContract).not.toHaveBeenCalled();
    expect(progress).toHaveBeenLastCalledWith({
      ...pending,
      status: "confirmed",
      confirmations: 3,
    });
  });

  it.each(["cancelled", "replaced"])(
    "does not treat a %s transaction as a successful lock",
    async (reason) => {
      actions.waitForTransactionReceipt.mockImplementationOnce(
        async (
          _config: unknown,
          { onReplaced }: { onReplaced: (value: unknown) => void }
        ) => {
          const receipt = { status: "success", transactionHash: hash };
          onReplaced({ reason, transactionReceipt: receipt });
          return receipt;
        }
      );
      await expect(
        confirmUsdtBridgeTransaction(config, pending, progress)
      ).rejects.toThrow("replaced or cancelled");
      expect(progress).not.toHaveBeenCalledWith(
        expect.objectContaining({ status: "confirmed" })
      );
    }
  );
});

describe("USDT bridge fees", () => {
  it("raises the max fee to the bridge chain minimum", async () => {
    await execute();
    for (const [, request] of actions.simulateContract.mock.calls)
      expect(request).toMatchObject({
        maxFeePerGas: USDT_BRIDGE.minMaxFeePerGas,
        maxPriorityFeePerGas: 0n,
      });
    expect(USDT_BRIDGE.minMaxFeePerGas).toBe(parseGwei("0.025"));
  });

  it("keeps a higher network max fee", async () => {
    actions.estimateFeesPerGas.mockResolvedValue({
      maxFeePerGas: parseGwei("0.1"),
      maxPriorityFeePerGas: parseGwei("0.01"),
    });
    await execute();
    for (const [, request] of actions.simulateContract.mock.calls)
      expect(request).toMatchObject({
        maxFeePerGas: parseGwei("0.1"),
        maxPriorityFeePerGas: parseGwei("0.01"),
      });
  });
});
