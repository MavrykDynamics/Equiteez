import { describe, expect, it } from "vitest";

import { getIntentNetworkIcon, getIntentTokenIcon } from "./intentAssetIcon";
import { INTENT_PICKER_NETWORKS } from "./intentNetworks";

describe("intent logos", () => {
  it("has a logo for every source network but Aptos", () => {
    const missing = INTENT_PICKER_NETWORKS.filter(
      ({ key }) => !getIntentNetworkIcon(key)
    ).map(({ key }) => key);
    expect(missing).toEqual(["aptos"]);
  });

  it("shares a coin's logo with its wrapped variants", () => {
    const usdt = getIntentTokenIcon("USDT", "tether");
    expect(usdt).toBeDefined();
    expect(getIntentTokenIcon("USDT0", "usdt0")).toBe(usdt);
    expect(getIntentTokenIcon("wUSDT")).toBe(usdt);
    expect(getIntentTokenIcon("wBTC", "wrapped-bitcoin")).toBe(
      getIntentTokenIcon("BTC", "bitcoin")
    );
  });

  it("leaves an unknown coin to the lettered fallback", () => {
    expect(getIntentTokenIcon("sUSDC", "spark-usdc")).toBeUndefined();
    expect(getIntentTokenIcon(undefined)).toBeUndefined();
  });
});
