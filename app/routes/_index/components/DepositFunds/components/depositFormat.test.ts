import { BigNumber } from "bignumber.js";
import { describe, expect, it } from "vitest";

import {
  formatArrivalEstimate,
  formatDepositAmount,
  formatDepositRate,
  formatEstimatedAmount,
  getHowItWorks,
} from "./depositFormat";

describe("deposit formats", () => {
  it.each([
    ["5000", "5,000.00"],
    ["0.1234", "0.1234"],
    ["24.921", "24.921"],
  ])("shows the exact amount %s as %s", (value, text) => {
    expect(formatDepositAmount(new BigNumber(value))).toBe(text);
  });

  it.each([
    ["4984.999", "4,984.99"],
    ["0.12345678", "0.123456"],
    ["1", "1.00"],
  ])("rounds the estimate %s down to %s", (value, text) => {
    expect(formatEstimatedAmount(new BigNumber(value))).toBe(text);
  });

  it.each([
    ["138.069", "138.06"],
    ["1.23456", "1.2345"],
    ["0.9999999", "0.99999"],
    ["1", "1.0000"],
  ])("shows the rate %s as %s", (value, text) => {
    expect(formatDepositRate(new BigNumber(value))).toBe(text);
  });

  it("names the arrival estimate, if there is one", () => {
    expect(formatArrivalEstimate(35)).toBe("~35 sec");
    expect(formatArrivalEstimate(600)).toBe("~10 min");
    expect(formatArrivalEstimate(null)).toBeNull();
  });

  it("explains each route by the service that carries it", () => {
    const params = {
      sent: "25.00 USDC",
      networkName: "Base",
      settlementSymbol: "USDT0",
      destinationSymbol: "wUSDT",
    };
    const intents = getHowItWorks({ ...params, isBridge: false });
    // USDT0 is what 1Click delivers; users know it as USDT.
    expect(intents).toContain("25.00 USDC on Base into USDT via NEAR Intents");
    expect(intents).toContain("automatically refunded");
    const bridge = getHowItWorks({ ...params, isBridge: true });
    expect(bridge).toContain("the same amount as wUSDT");
    expect(bridge).not.toContain("NEAR Intents");
  });
});
