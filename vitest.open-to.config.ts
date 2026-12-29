import { defineConfig } from "vitest/config";
import { PROXY_CA } from "./tests/proxy-ca.ts";

// Set here for the reason vitest.config.ts gives.
process.env.NODE_EXTRA_CA_CERTS ??= PROXY_CA;

// Apart from `pnpm test`: these cases start Keycloak again with another
// BROKER_OPEN_TO, and `tests/stack.test.ts` then asks for a reset.
export default defineConfig({
  test: {
    include: ["tests/open-to/**/*.test.ts"],
    pool: "forks",
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 120_000,
  },
});
