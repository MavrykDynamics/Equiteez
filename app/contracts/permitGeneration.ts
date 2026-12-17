/**
 * Reviewed contract code the app signs permits for, as fingerprints from
 * docs/fixtures/permit-deployment (scriptFingerprint ignores the order of
 * top-level sections, which differs between RPC endpoints). Unknown code fails
 * before signing: there is no address or catalog override.
 *
 * Add a new generation BEFORE the contracts are redeployed with new code, or
 * every permit on them is refused.
 */
export type OrderbookGeneration = {
  script: string;
  /** Stored in the orderbook's lambda ledger, outside its script */
  permitLambda: string;
  /** Transfers RWA token ID 0 */
  sellLambda: string;
};

export const permitGeneration = {
  orderbook: [
    // Deployed on Basenet as of December 17, 2026: currencies can be paused
    {
      script:
        "d1a1355ffde165eae1fa3483b52144a573f6576f7825c5938c7188a25e381606",
      permitLambda:
        "e017ba25b23b76938a1b0f3a9a92bfd8599a25dfab977a84ee5303c8e392a321",
      sellLambda:
        "0c0e3f20182af286b4288556c7c131a7c383257f8e6df640eee1f8ed97333970",
    },
    // October 2026
    {
      script:
        "f70f9eed413e7caa18411d0f2b19299d94e8d9c3ade4a7cd0670f7e0d1daf3d4",
      permitLambda:
        "4797fb5b8afb578c9f1b2d05c9b01e738c16b9bd3bc2f2ea3b8789650ed2a596",
      sellLambda:
        "083589246b3b2e37b5ef9453310c351d9d559d49da413a83fadd76ceb139f267",
    },
  ] as readonly OrderbookGeneration[],
  quote_token: [
    "4983d8c9fe0a80789de220df83c834d9ee7814fff5a2fe7e991d26ec3e6cfbcd",
  ] as readonly string[],
  rwa_token: [
    "83e240d3ef95db559a87c71e8d944669264758301c90d82fec493ebcc498101f",
  ] as readonly string[],
  /** The only RWA token ID the reviewed sell lambdas transfer */
  rwaTokenId: "0",
} as const;

export const findOrderbookGeneration = (script: string) =>
  permitGeneration.orderbook.find((generation) => generation.script === script);
