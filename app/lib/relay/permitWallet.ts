/**
 * Permit signing with the connected wallet, Mavryk Wallet or email wallet.
 * Both sign the same PACK bytes through `signAuthPayload`, which also drops a
 * signature that arrives after the wallet changed.
 */
import type { PermitRuntime } from "~/contracts/permit";
import type { WalletContextValue } from "~/providers/WalletProvider/wallet.types";

export function createPermitWallet({
  getIdentity,
  signAuthPayload,
}: Pick<WalletContextValue, "getIdentity" | "signAuthPayload">): Pick<
  PermitRuntime,
  "getSigner" | "signPacked"
> {
  return {
    getSigner: () => {
      const identity = getIdentity();

      return identity
        ? {
            address: identity.address,
            publicKey: identity.publicKey,
            network: identity.walletNetwork,
          }
        : null;
    },
    signPacked: async (packedHex) => {
      const { publicKey, signature } = await signAuthPayload(packedHex);

      return { publicKey, signature };
    },
  };
}
