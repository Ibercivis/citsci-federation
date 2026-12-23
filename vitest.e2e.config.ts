import { defineConfig } from "vitest/config";
import { releaseReporter } from "./tests/e2e/release-reporter.ts";
import { PROXY_CA } from "./tests/proxy-ca.ts";

// Set here for the reason vitest.config.ts gives. Chromium trusts the
// certificate authority through tests/e2e/composition.ts.
process.env.NODE_EXTRA_CA_CERTS ??= PROXY_CA;

// The end-to-end tests: tests/e2e/composition.ts has their rules. They need
// `pnpm apps:up`, not `pnpm broker:up`. Not `@playwright/test`: that is a second
// runner, and its parallel workers are of no use on one shared composition.
export default defineConfig({
  test: {
    include: ["tests/e2e/**/*.test.ts"],
    pool: "forks",
    // One Broker session per browser context, but the applications are shared:
    // two files signing the same Person in at once would race on the accounts
    // the first arrival creates.
    fileParallelism: false,
    // A front end that boots, a sign-in through the Broker and a return through
    // a callback page is several page loads, each waiting on JavaScript.
    testTimeout: 90_000,
    hookTimeout: 120_000,
    reporters: ["default", releaseReporter()],
  },
});
