import { describe, expect, it } from "vitest";
import type { Connector } from "wagmi";

import { getEvmWalletGroups } from "./evmWalletOptions";

const connector = (
  uid: string,
  rkDetails?: Record<string, unknown>,
  id = uid
) => ({ uid, id, name: uid, rkDetails }) as unknown as Connector;
const getUri = (uri: string) => uri;

const groups = (connectors: Connector[]) =>
  getEvmWalletGroups(connectors).map(({ title, wallets }) => [
    title,
    wallets.map(({ name }) => name),
  ]);

describe("getEvmWalletGroups", () => {
  it("lists the browser's wallets first, then RainbowKit's by group", () => {
    expect(
      groups([
        connector("rabby", {
          id: "rabby",
          name: "Rabby",
          groupName: "Recommended",
          installed: false,
        }),
        connector("trust", {
          id: "trust",
          name: "Trust",
          groupName: "Other",
          qrCode: { getUri },
        }),
        connector("MetaMask", undefined, "io.metamask"),
      ])
    ).toEqual([
      ["Installed", ["MetaMask"]],
      ["Popular", ["Rabby"]],
      ["More", ["Trust"]],
    ]);
  });

  it("lists the popular wallets in the design's order and names", () => {
    const popular = [
      { id: "other", name: "Other" },
      { id: "rabby", name: "Rabby Wallet" },
      { id: "coinbase", name: "Coinbase Wallet" },
      { id: "walletConnect", name: "WalletConnect" },
    ];
    expect(
      groups(
        popular.map((details) =>
          connector(details.id, { ...details, groupName: "Recommended" })
        )
      )
    ).toEqual([
      ["Popular", ["Coinbase Wallet", "WalletConnect", "Rabby", "Other"]],
    ]);
  });

  it("shows a wallet found in the browser once", () => {
    expect(
      groups([
        connector("MetaMask", undefined, "io.metamask"),
        connector("mm", {
          id: "metaMask",
          name: "MetaMask",
          rdns: "io.metamask",
          groupName: "Recommended",
        }),
      ])
    ).toEqual([["Installed", ["MetaMask"]]]);
  });

  it("hides WalletConnect's second connector with its own popup", () => {
    expect(
      groups([
        connector("wc", {
          id: "walletConnect",
          name: "WalletConnect",
          isWalletConnectModalConnector: true,
        }),
      ])
    ).toEqual([]);
  });

  it("does not call Coinbase installed: it opens its own window", () => {
    const [group] = getEvmWalletGroups([
      connector("cb", {
        id: "coinbase",
        name: "Coinbase Wallet",
        groupName: "Recommended",
        installed: true,
        qrCode: { getUri },
      }),
    ]);
    expect(group.title).toBe("Popular");
    expect(group.wallets[0]).toMatchObject({
      isInstalled: false,
      isReady: true,
    });
    expect(group.wallets[0].getQrUri).toBeUndefined();
  });
});
