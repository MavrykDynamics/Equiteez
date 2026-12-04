import { useAppConfig } from "~/lib/apis/rwa/appConfig";
import { isWalletChoiceEnabled } from "~/providers/WalletProvider/dynamic/dynamic.config";
import { useWalletContext } from "~/providers/WalletProvider/wallet.provider";

import { getSignInOptions, type SignInOptions } from "./signInOptions";

export function useSignInOptions(): SignInOptions {
  const { dynamic } = useWalletContext();
  const appConfig = useAppConfig();

  return getSignInOptions({
    walletProviders: appConfig?.walletProviders,
    isDynamicAvailable: Boolean(dynamic),
    isWalletChoiceEnabled: isWalletChoiceEnabled(),
  });
}
