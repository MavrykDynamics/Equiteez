import tsconfigPaths from "vite-tsconfig-paths";
import { defineConfig } from "vitest/config";

// Live API contract suite (api-contract/). Kept out of vitest.config.ts so
// `npm run test` never calls the network.
export default defineConfig({
  plugins: [tsconfigPaths()],
  test: {
    environment: "node",
    include: ["api-contract/**/*.test.ts"],
    testTimeout: 180_000,
  },
});
