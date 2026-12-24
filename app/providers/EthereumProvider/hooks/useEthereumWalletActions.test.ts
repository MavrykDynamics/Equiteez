import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";

import { useEthereumWalletActions } from "./useEthereumWalletActions";

const mocks = vi.hoisted(() => ({
  setState: vi.fn(),
  disconnectAsync: vi.fn(),
  switchChainAsync: vi.fn(),
  openConnectModal: vi.fn() as (() => void) | undefined,
}));
vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react")>()),
  useState: () => [null, mocks.setState],
}));
vi.mock("@rainbow-me/rainbowkit", () => ({
  useConnectModal: () => ({ openConnectModal: mocks.openConnectModal }),
}));
vi.mock("wagmi", () => ({
  useDisconnect: () => ({ disconnectAsync: mocks.disconnectAsync }),
  useSwitchChain: () => ({ switchChainAsync: mocks.switchChainAsync }),
}));
vi.mock("../ethereum.config", () => ({ ETHEREUM_CHAIN: { id: 421614 } }));
vi.mock("../helpers/ethereumErrors", () => ({
  getEthereumErrorMessage: (error: Error, action: string) =>
    `${action}: ${error.message}`,
}));

function setup() {
  let actions!: ReturnType<typeof useEthereumWalletActions>;
  function Harness() {
    actions = useEthereumWalletActions(true, undefined, 1);
    return null;
  }
  renderToString(createElement(Harness));
  return actions;
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.openConnectModal = vi.fn();
});

it("opens the RainbowKit connect modal and clears the previous error", () => {
  const openConnectModal = vi.fn();
  mocks.openConnectModal = openConnectModal;
  setup().connect();
  expect(mocks.setState).toHaveBeenCalledWith(null);
  expect(openConnectModal).toHaveBeenCalledOnce();
});

it("does nothing on connect while RainbowKit offers no modal (connected)", () => {
  mocks.openConnectModal = undefined;
  expect(() => setup().connect()).not.toThrow();
});

it("maps switch and disconnect failures to messages", async () => {
  mocks.switchChainAsync.mockRejectedValueOnce(new Error("Switch declined"));
  mocks.disconnectAsync.mockRejectedValueOnce(new Error("Busy"));
  const actions = setup();
  await actions.switchNetwork();
  expect(mocks.switchChainAsync).toHaveBeenCalledWith({ chainId: 421614 });
  expect(mocks.setState).toHaveBeenCalledWith("switchNetwork: Switch declined");
  await actions.signOut();
  expect(mocks.setState).toHaveBeenCalledWith("disconnect: Busy");
});

it("clears the pending state and error on reset", async () => {
  mocks.switchChainAsync.mockRejectedValueOnce(new Error("Switch declined"));
  const actions = setup();
  await actions.switchNetwork();
  mocks.setState.mockClear();
  actions.resetError();
  expect(mocks.setState.mock.calls).toEqual([[false], [null]]);
});

it("ignores late wallet errors after reset and releases the pending action guard", async () => {
  let rejectSwitch!: (error: Error) => void;
  mocks.switchChainAsync.mockImplementationOnce(
    () =>
      new Promise<void>((_, reject) => {
        rejectSwitch = reject;
      })
  );
  const actions = setup();
  const pending = actions.switchNetwork();
  // A second action while one is running is ignored.
  await actions.signOut();
  expect(mocks.disconnectAsync).not.toHaveBeenCalled();
  actions.resetError();
  mocks.setState.mockClear();
  rejectSwitch(new Error("Late rejection"));
  await pending;
  expect(mocks.setState).not.toHaveBeenCalled();
  await actions.switchNetwork();
  expect(mocks.switchChainAsync).toHaveBeenCalledTimes(2);
});
