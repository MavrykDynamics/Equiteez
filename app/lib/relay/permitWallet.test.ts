import { ed25519 } from "@noble/curves/ed25519.js";
import bs58 from "bs58";
import { describe, expect, it, vi } from "vitest";

import vectors from "../../../docs/fixtures/permit-deployment/signature-vectors.json";
import { verifyPermitSignature } from "~/contracts/permitCodec";
import { decodeHex, deriveMavrykKeys } from "~/lib/mavryk/keys";
import {
  signDynamicAuthPayload,
  type DynamicSession,
} from "~/providers/WalletProvider/dynamic/dynamicSession.client";
import type { WalletIdentity } from "~/providers/WalletProvider/wallet.types";

import { createPermitWallet } from "./permitWallet";

const { payload } = vectors.vectors[0];

describe("createPermitWallet", () => {
  it("describes the connected wallet at the time of the call", () => {
    let identity: Partial<WalletIdentity> | null = {
      address: "mv1",
      publicKey: "edpk",
      walletNetwork: "basenet",
    };
    const wallet = createPermitWallet({
      getIdentity: () => identity as WalletIdentity | null,
      signAuthPayload: vi.fn(),
    });

    expect(wallet.getSigner()).toEqual({
      address: "mv1",
      publicKey: "edpk",
      network: "basenet",
    });
    identity = null;
    expect(wallet.getSigner()).toBeNull();
  });

  it("signs a permit an email wallet's key verifies", async () => {
    const secretKey = new Uint8Array(32).fill(9);
    const solAddress = bs58.encode(ed25519.getPublicKey(secretKey));
    const keys = deriveMavrykKeys(solAddress);
    const account = { id: "wallet", address: solAddress };
    // Dynamic gets the 32-byte digest as hex and returns base58
    const session = {
      client: {
        getWalletAccounts: () => [account],
        signMessage: async (_wallet: unknown, digest: string) =>
          bs58.encode(ed25519.sign(decodeHex(digest), secretKey)),
      },
      wallet: { walletId: "wallet", solAddress, ...keys },
    } as unknown as DynamicSession;
    const wallet = createPermitWallet({
      getIdentity: () => null,
      signAuthPayload: (hex) =>
        signDynamicAuthPayload(session, hex, () => false),
    });

    const signed = await wallet.signPacked(payload);

    expect(signed.publicKey).toBe(keys.publicKey);
    expect(() =>
      verifyPermitSignature(
        payload,
        signed.publicKey,
        signed.signature,
        keys.address
      )
    ).not.toThrow();
  });

  it("passes the wallet's refusal on", async () => {
    const wallet = createPermitWallet({
      getIdentity: () => null,
      signAuthPayload: () => Promise.reject(new Error("Aborted")),
    });

    await expect(wallet.signPacked(payload)).rejects.toThrow("Aborted");
  });
});
