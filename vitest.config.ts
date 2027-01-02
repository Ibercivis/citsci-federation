import { configDefaults, defineConfig } from "vitest/config";
import { WORKERS_THAT_TRUST_THE_PROXY } from "./tests/proxy-trust.ts";

export default defineConfig({
  test: {
    pool: WORKERS_THAT_TRUST_THE_PROXY,
    include: ["tests/**/*.test.ts"],
    // Run by `vitest.e2e.config.ts` and `vitest.open-to.config.ts`.
    exclude: [...configDefaults.exclude, "tests/e2e/**", "tests/open-to/**"],
    // Each case drives a real authorization code flow against a real Broker,
    // and several cases sign the same Identity in and out.
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 120_000,
  },
});
