import { BeaconWallet } from "@mavrykdynamics/taquito-beacon-wallet";
import {
  AccountInfo,
  BeaconEvent,
  NetworkType,
  SigningType,
} from "@mavrykdynamics/beacon-dapp";
import { MavrykToolkit } from "@mavrykdynamics/taquito";
import type { BeaconWallet as BeaconWalletType } from "@mavrykdynamics/taquito-beacon-wallet";

// consts
import {
  basenetNetRpcnode,
  RPC_NODE,
  rpcNodeSchema,
  RPCNodeType,
} from "app/consts/rpcNodes";
import { withCachedChainId } from "~/lib/utils/chainId";
import { getItemFromStorage } from "~/lib/utils/local-storage";

// utils

// Need to use as cuz NetworkType is enum and ts don't understand that all types are correct
const WALLET_NETWORK = "basenet" as NetworkType;
const DAPP_METADATA = {
  // name: process.env.REACT_APP_NAME,
  name: "Equiteez",
  preferredNetwork: WALLET_NETWORK,
};

export const getRpcNode = (): RPCNodeType => {
  const rpcNode =
    getItemFromStorage<RPCNodeType>(RPC_NODE, rpcNodeSchema) ??
    basenetNetRpcnode;
  return rpcNode;
};

export function dappClient() {
  let instance: BeaconWalletType | undefined;

  function init() {
    return new BeaconWallet(DAPP_METADATA);
  }

  function loadWallet() {
    if (!instance) instance = init();
    return instance;
  }

  function getDAppClient() {
    return loadWallet().client;
  }

  function getDAppClientWallet() {
    return loadWallet();
  }

  async function listenToActiveAccount(
    setAccount: (acc: AccountInfo | null) => void
  ) {
    const client = getDAppClient();

    await client
      .subscribeToEvent(BeaconEvent.ACTIVE_ACCOUNT_SET, (account) => {
        // An active account has been set, update the dApp UI
        if (account?.address) {
          console.log(
            `${BeaconEvent.ACTIVE_ACCOUNT_SET} triggered: `,
            account.address
          );
        }

        setAccount(account ?? null);
      })
      .catch((err) => {
        throw err;
      });

    const activeAccount = await client.getActiveAccount();
    setAccount(activeAccount ?? null);
  }

  async function connectAccount() {
    try {
      const client = getDAppClient();

      await client.requestPermissions({
        network: {
          type: WALLET_NETWORK,
          rpcUrl: getRpcNode(),
        },
      });
    } catch (error) {
      console.log("request account error:", error);
      throw error;
    }
  }

  function tezos() {
    const wallet = getDAppClientWallet();
    const Tezos = withCachedChainId(new MavrykToolkit(getRpcNode()));

    if (wallet) Tezos.setWalletProvider(wallet);

    return Tezos;
  }

  /**
   * Signs complete PACK bytes (starting with 05) with the active account.
   * MICHELINE, not RAW: RAW makes the extension add its own envelope.
   */
  async function signMichelinePayload(payload: string) {
    const client = getDAppClient();
    const account = await client.getActiveAccount();

    if (!account?.address || !account.publicKey) {
      throw new Error("No active account");
    }

    const { signature } = await client.requestSignPayload({
      payload,
      sourceAddress: account.address,
      signingType: SigningType.MICHELINE,
    });

    return {
      address: account.address,
      publicKey: account.publicKey,
      signature,
    };
  }

  async function disconnectWallet() {
    try {
      const wallet = getDAppClientWallet();
      // await wallet.disconnect();
      await wallet.clearActiveAccount();
    } catch (error) {
      console.log("disconnectWallet error:", error);
      throw error;
    }
  }

  return {
    listenToActiveAccount,
    loadWallet,
    getDAppClient,
    connectAccount,
    tezos,
    signMichelinePayload,
    disconnectWallet,
  };
}
