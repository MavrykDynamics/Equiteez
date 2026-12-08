import { describe, expect, it } from "vitest";

import { getSignInOptions } from "./signInOptions";

const options = (
  walletProviders: ("mavryk_extension" | "dynamic")[] | undefined,
  { isDynamicAvailable = true, isWalletChoiceEnabled = false } = {}
) =>
  getSignInOptions({
    walletProviders,
    isDynamicAvailable,
    isWalletChoiceEnabled,
  });

describe("getSignInOptions", () => {
  it("shows the choice when the backend offers both providers", () => {
    expect(options(["mavryk_extension", "dynamic"])).toEqual({
      canChooseWallet: true,
      canUseEmail: true,
    });
  });

  it("goes straight to the only provider offered", () => {
    expect(options(["dynamic"], { isWalletChoiceEnabled: true })).toEqual({
      canChooseWallet: false,
      canUseEmail: true,
    });
    expect(options(["mavryk_extension"])).toEqual({
      canChooseWallet: false,
      canUseEmail: false,
    });
  });

  it("leaves out Dynamic when this build has no email wallets", () => {
    expect(
      options(["mavryk_extension", "dynamic"], { isDynamicAvailable: false })
    ).toEqual({ canChooseWallet: false, canUseEmail: false });
  });

  it("falls back to the build flags without a provider list", () => {
    expect(options(undefined, { isWalletChoiceEnabled: true })).toEqual({
      canChooseWallet: true,
      canUseEmail: true,
    });
    expect(options([])).toEqual({ canChooseWallet: false, canUseEmail: true });
    expect(options(undefined, { isDynamicAvailable: false })).toEqual({
      canChooseWallet: false,
      canUseEmail: false,
    });
  });
});
