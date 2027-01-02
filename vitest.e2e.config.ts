import { defineConfig } from "vitest/config";
import { releaseReporter } from "./tests/e2e/release-reporter.ts";
import { WORKERS_THAT_TRUST_THE_PROXY } from "./tests/proxy-trust.ts";

// Their rules: tests/e2e/composition.ts.
export default defineConfig({
  test: {
    include: ["tests/e2e/**/*.test.ts"],
    pool: WORKERS_THAT_TRUST_THE_PROXY,
    // The applications are shared: two files signing the same Person in at once
    // would race on the accounts that the first arrival creates.
    fileParallelism: false,
    // One crossing is several page loads, each waiting on JavaScript.
    testTimeout: 90_000,
    hookTimeout: 120_000,
    reporters: ["default", releaseReporter()],
  },
});
