import { arbitrumSepolia } from "wagmi/chains";
import { expect, it } from "vitest";

import { INTENTS_EVM_CHAINS } from "~/consts/intents";
import { createEthereumConfig } from "./ethereum.config";

it("renders on the server without wallet connectors", () => {
  expect(typeof window).toBe("undefined");
  const config = createEthereumConfig();
  expect(config.connectors).toEqual([]);
  // The bridge chain stays first: RainbowKit falls back to it on connect.
  expect(config.chains.map((chain) => chain.id)).toEqual([
    arbitrumSepolia.id,
    ...INTENTS_EVM_CHAINS.map((chain) => chain.id),
  ]);
  expect(config._internal.ssr).toBe(true);
  expect(config.storage?.key).toBe("equiteez.ethereum");
});
