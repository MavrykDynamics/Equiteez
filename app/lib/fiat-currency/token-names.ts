import { stablecoinContract } from "~/consts/contracts";

/**
 *
 * @param tokenGqlSymbol symbol of token in GQL or feed name to use tokens symbol for interaction on frontend, cuz addresses can have identical metadata, that is not ok
 * @returns null if token is not used, or {name, symbol} obj for token, if it's used
 *
 * need to do this mapper cuz back-end can't send valid names and it can have token duplicates
 */

// TODO use tokens data instead of hardcoded values
export const getTokenSlugByFeed = (tokenGqlSymbol: string) => {
  switch (tokenGqlSymbol.toLowerCase()) {
    case "usdt/usd":
    case "usdt":
      return stablecoinContract.concat("_0");

    case "mvrk/usd":
    case "mvrk":
      return "mav";

    default:
      return null;
  }
};
