import { afterEach, describe, expect, it, vi } from "vitest";

import {
  getIntentsEvmRpcUrls,
  INTENTS_EVM_CHAINS,
  parseEvmRpcOverrides,
} from "./intents";

afterEach(() => vi.restoreAllMocks());

describe("EVM source chain RPCs", () => {
  it("gives every chain at least two RPCs, none of the failing defaults", () => {
    for (const chain of INTENTS_EVM_CHAINS) {
      const urls = getIntentsEvmRpcUrls(chain.id, {});
      expect(urls.length).toBeGreaterThanOrEqual(2);
      for (const url of urls) {
        expect(url).toMatch(/^https:\/\//);
        expect(url).not.toMatch(/eth\.merkle\.io|polygon-rpc\.com/);
      }
    }
  });

  it("tries overrides first, in order, without duplicates", () => {
    const overrides = parseEvmRpcOverrides(
      " 1=https://eth.example/KEY , 137=https://polygon.example,1=https://eth-2.example,1=https://eth.drpc.org"
    );
    expect(overrides).toEqual({
      1: [
        "https://eth.example/KEY",
        "https://eth-2.example",
        "https://eth.drpc.org",
      ],
      137: ["https://polygon.example"],
    });
    const urls = getIntentsEvmRpcUrls(1, overrides);
    expect(urls.slice(0, 3)).toEqual(overrides[1]);
    expect(urls.filter((url) => url === "https://eth.drpc.org")).toHaveLength(
      1
    );
    expect(getIntentsEvmRpcUrls(8453, overrides)[0]).toBe(
      "https://mainnet.base.org"
    );
  });

  it("skips invalid entries without logging their URLs", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(
      parseEvmRpcOverrides(
        "http://insecure.example/KEY,eth=https://a.example,1=https://ok.example"
      )
    ).toEqual({ 1: ["https://ok.example"] });
    expect(warn).toHaveBeenCalledOnce();
    expect(String(warn.mock.calls[0][0])).not.toContain("KEY");
    expect(parseEvmRpcOverrides(undefined)).toEqual({});
    expect(parseEvmRpcOverrides("")).toEqual({});
  });
});
