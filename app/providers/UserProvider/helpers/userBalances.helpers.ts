import * as signalR from "@microsoft/signalr";

// types
import {
  UserContext,
  UserTzktTokensBalancesType,
} from "../user.provider.types";

// helpers
import { api } from "app/lib/utils/api";
import {
  emptyUserTzktAccountSchema,
  userTzktAccountSchema,
  userTzktTokenBalancesSchema,
  userTzktWSAccountSchema,
} from "./user.schemes";
import { MVRK_CONTRACT_ADDRESS, TokenMetadata } from "~/lib/metadata";
import { getTokenDataByAddress } from "~/providers/TokensProvider/utils/getTokenDataByAddress";
import BigNumber from "bignumber.js";
import { atomsToTokens } from "~/lib/utils/formaters";
import { toTokenSlug } from "~/lib/assets";

// consts
const REACT_APP_TZKT_API = process.env.API_URL;

/**
 * nomalize user tokens fetched from tzkt, they have different structure from indexer ones
 */
export const normalizeUserTzktTokensBalances = ({
  userAddress,
  indexerData,
  tokensMetadata,
}: {
  indexerData: UserTzktTokensBalancesType;
  tokensMetadata: StringRecord<TokenMetadata>;
  userAddress: string | null;
}) => {
  const result = indexerData.reduce<
    NonNullable<UserContext["userTokensBalances"]>
  >(
    (
      acc,
      {
        balance,
        token,
        account: { address },
      }
    ) => {
      const tokenAddress = token.contract.address;
      const tokenId = token.tokenId ?? token.id ?? 0;
      const tokenSlug = toTokenSlug(tokenAddress, tokenId);
      const tokenMetadata = getTokenDataByAddress({
        tokenAddress: tokenSlug,
        tokensMetadata,
      });

      if (!tokenMetadata || userAddress !== address) return acc;
      const { decimals } = tokenMetadata;
      const normalizedBalance = atomsToTokens(balance, decimals);

      acc[tokenSlug] = normalizedBalance;

      if (new BigNumber(tokenId).isZero() || !acc[tokenAddress]) {
        acc[tokenAddress] = normalizedBalance;
      }

      return acc;
    },
    {}
  );

  return result;
};

/**
 * function to get token balance of the user
 */
export const getUserTokenBalanceByAddress = ({
  userTokensBalances,
  tokenAddress,
}: {
  userTokensBalances: UserContext["userTokensBalances"];
  tokenAddress?: string | null;
}): BigNumber => {
  if (!userTokensBalances || !tokenAddress) return new BigNumber(0);
  return userTokensBalances[tokenAddress] ?? new BigNumber(0);
};

/**
 * load tokens from tzkt api for user, for xtz we need to load user tzkt profile
 *
 * we can get 2 cases here
 *
 * 1. user don't exist, it will return emptyUserTzktAccountSchema response and userTzktTokenBalancesSchema will we just [], so we'll return empty object, no tokens means on tzkt
 * 2. user exists, it will return userTzktAccountSchema with xtz balance data, and userTzktTokenBalancesSchema array of all other tokens, we will normalize them and return
 */
export const fetchTzktUserBalances = async ({
  userAddress,
  tokensMetadata,
}: {
  userAddress: string;
  tokensMetadata: StringRecord<TokenMetadata>;
}) => {
  try {
    const [{ data: tokensData }, { data: accountData }] = await Promise.all([
      api(`${REACT_APP_TZKT_API}/tokens/balances?account.eq=${userAddress}`),
      api(`${REACT_APP_TZKT_API}/accounts/${userAddress}`),
    ]);

    const isUserEmptyOnTzkt = emptyUserTzktAccountSchema.safeParse(accountData);

    if (isUserEmptyOnTzkt.success) return {};

    const parsedUserTzktTokensData =
      userTzktTokenBalancesSchema.safeParse(tokensData);
    const parsedUserXtzTokenBalance =
      userTzktAccountSchema.safeParse(accountData);

    if (parsedUserTzktTokensData.success && parsedUserXtzTokenBalance.success) {
      return normalizeUserTzktTokensBalances({
        indexerData: parsedUserTzktTokensData.data,
        userAddress,
        tokensMetadata,
      });
    }

    throw new Error(
      "Error occured while loading your balances, try to reload the page, or change user"
    );
  } catch (e) {
    // undefined tells the caller the load failed (unlike {} for an empty account)
    console.error(e);
    return undefined;
  }
};

// -------- TZKT sockets handlers --------
/**
 * opens websocket connection to tzkt, via signalR library
 * @returns opened socket instance
 */
export const openTzktWebSocket = async (): Promise<signalR.HubConnection> => {
  try {
    const tzktSocket = new signalR.HubConnectionBuilder()
      .withUrl(`${REACT_APP_TZKT_API}/ws`, {
        skipNegotiation: true,
        transport: signalR.HttpTransportType.WebSockets,
      })
      // without it a dropped connection (sleep, network blip) never comes
      // back and onreconnected never fires
      .withAutomaticReconnect()
      .build();

    // open connection
    await tzktSocket.start();

    return tzktSocket;
  } catch (e) {
    throw new Error("Couldn't open tzkt socket connection");
  }
};

/**
 * subscribe to current user on tzkt websocket
 */
export const attachTzktSocketsEventHandlers = ({
  userAddress,
  handleTokens,
  tzktSocket,
  handleDisconnect,
  handleOnReconnected,
}: {
  userAddress: string;
  handleTokens: (tokens: UserTzktTokensBalancesType) => void;
  tzktSocket: signalR.HubConnection;
  handleDisconnect: (error?: Error) => void;
  handleOnReconnected: (userAddress: string) => void;
}) => {
  tzktSocket.on("token_balances", (msg) => {
    console.log("%ctzktSocket on token_balances msg", "color: aqua", { msg });

    if (!msg.data) return;

    try {
      if (process.env.NODE_ENV === "development")
        console.log("%ctzktSocket on token_balances msg", "color: aqua", {
          data: msg.data,
        });
      const tokensBalances = userTzktTokenBalancesSchema.parse(msg.data);
      handleTokens(tokensBalances);
    } catch (e) {
      if (process.env.NODE_ENV === "development")
        console.error("tzkt tokens balance parse error: ", { e, msg });
    }
  });

  tzktSocket.on("accounts", (msg) => {
    console.log("%ctzktSocket on accounts msg", "color: aqua", { msg });

    if (!msg.data) return;

    try {
      const [{ balance, address }] = userTzktWSAccountSchema.parse(msg.data);
      handleTokens([
        {
          token: { contract: { address: MVRK_CONTRACT_ADDRESS } },
          balance: balance.toString(),
          account: { address },
        },
      ]);
    } catch (e) {
      if (process.env.REACT_APP_ENV === "prod")
        console.error("tzkt xtz token balance parse error: ", { e, msg });
    }
  });

  const subscribe = () =>
    Promise.all([
      // subscribe to account's tokens
      tzktSocket.invoke("SubscribeToTokenBalances", {
        account: userAddress,
      }),
      // subscribe to account data to get xtz balance ):
      tzktSocket.invoke("SubscribeToAccounts", {
        addresses: [userAddress],
      }),
    ]).catch((e) => console.error("tzkt subscribe error: ", e));

  void subscribe();

  tzktSocket.onclose(handleDisconnect);
  tzktSocket.onreconnecting(handleDisconnect);
  // TzKT drops subscriptions with the connection: subscribe again, then
  // reload the full balances, since updates were missed meanwhile
  tzktSocket.onreconnected(() => {
    void subscribe();
    handleOnReconnected(userAddress);
  });
};
