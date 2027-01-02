import { configDefaults, defineConfig } from "vitest/config";
import { WORKERS_THAT_TRUST_THE_PROXY } from "./tests/proxy-trust.ts";

export default defineConfig({
  test: {
    pool: WORKERS_THAT_TRUST_THE_PROXY,
    include: ["tests/**/*.test.ts"],
    exclude: [...configDefaults.exclude, "tests/e2e/**", "tests/open-to/**"],
    // Why not in parallel: docs/verification.md.
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 120_000,
  },
});
