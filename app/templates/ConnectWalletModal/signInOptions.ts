/**
 * Which sign-in the app offers. The backend's `walletProviders`
 * (`/app/config`) decides when it is there: one provider signs in with it
 * straight away, two show the wallet choice. Without it (loading, failed, an
 * older backend) the build flags decide, as before.
 */
import type { WalletProviderKind } from "~/services/direct/attempt.types";

export type SignInOptions = {
  /** Show "Mavryk Wallet" next to the email wallet */
  canChooseWallet: boolean;
  /** The email wallet (Dynamic) is offered; false: Mavryk Wallet only */
  canUseEmail: boolean;
};

export function getSignInOptions({
  walletProviders,
  isDynamicAvailable,
  isWalletChoiceEnabled,
}: {
  walletProviders?: WalletProviderKind[];
  /** Dynamic is configured in this build (an environment id is set) */
  isDynamicAvailable: boolean;
  /** WALLET_CHOICE_ENABLED, the fallback */
  isWalletChoiceEnabled: boolean;
}): SignInOptions {
  // A provider this build cannot run is left out
  const offered = walletProviders?.filter(
    (provider) => provider !== "dynamic" || isDynamicAvailable
  );

  if (offered?.length) {
    const canUseEmail = offered.includes("dynamic");

    return {
      canUseEmail,
      canChooseWallet: canUseEmail && offered.includes("mavryk_extension"),
    };
  }

  return {
    canUseEmail: isDynamicAvailable,
    canChooseWallet: isDynamicAvailable && isWalletChoiceEnabled,
  };
}
