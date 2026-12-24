import { BaseError, UserRejectedRequestError } from "viem";

/** Connect errors are shown by the RainbowKit modal itself. */
export type EthereumAction = "switchNetwork" | "disconnect";

export function getEthereumErrorMessage(
  error: unknown,
  action: EthereumAction
) {
  if (action === "disconnect")
    return "Unable to disconnect the Ethereum wallet. Please try again.";

  const isRejected =
    error instanceof UserRejectedRequestError ||
    (error instanceof BaseError &&
      error.walk(
        (cause) => cause instanceof UserRejectedRequestError
      ) instanceof UserRejectedRequestError);

  return isRejected
    ? "Network switch was declined. Switch to Arbitrum Sepolia to continue."
    : "Unable to switch networks. Select Arbitrum Sepolia in your wallet and try again.";
}
