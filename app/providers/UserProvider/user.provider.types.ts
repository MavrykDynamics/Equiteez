import { z } from "zod";

// types

export type TokenAddressType = string;

import {
  userTzktTokenBalancesSchema,
  userTzktWSAccountSchema,
} from "./helpers/user.schemes";
import BigNumber from "bignumber.js";
import type { DisconnectOptions } from "~/providers/WalletProvider/wallet.types";

// User tokens types
export type UserTzktTokensBalancesType = z.infer<
  typeof userTzktTokenBalancesSchema
>;
export type UserTzktAccountType = z.infer<typeof userTzktWSAccountSchema>;
export type EmptyUserTzktAccountType = z.infer<typeof userTzktWSAccountSchema>;
export type UserTzktWSAccountType = z.infer<typeof userTzktWSAccountSchema>;

export type UserTzKtTokenBalances = {
  userAddress: string | null;
  tokens: Record<TokenAddressType, BigNumber>;
};

// Context types
export type UserContext = UserContextStateType & {
  isLoading: boolean;

  // actions
  connect: () => void;
  /**
   * Connect with the given step (e.g. email code check), then sign in. A step
   * resolving to false did not connect, and no sign-in follows.
   */
  connectWithWallet: (connectWallet: () => Promise<unknown>) => Promise<void>;
  refetchUserAccountStatus: () => Promise<void>;
  refetchUserBalances: () => Promise<void>;
  signOut: (options?: DisconnectOptions) => Promise<void>;
  changeUser: () => void;
};

export type UserContextStateType = {
  userAddress: string | null;
  isKyced: boolean;
  hasOrders: boolean;
  isAdmin: boolean;

  userTokensBalances: Record<TokenAddressType, BigNumber>;
};
