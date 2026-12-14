import { defineConfig } from "vitest/config";
import { releaseReporter } from "./tests/e2e/release-reporter.ts";
import { PROXY_CA } from "./tests/proxy-ca.ts";

// The proxy's certificate authority, trusted by Node in each worker for the
// reason vitest.config.ts gives. Chromium is told separately
// (tests/e2e/composition.ts).
process.env.NODE_EXTRA_CA_CERTS ??= PROXY_CA;

/**
 * The end-to-end tests (seam 3 in the spec, ADR-0010): the Brokered Apps used
 * from outside, the way a Person uses them, across the Brokered Composition.
 * `pnpm test:e2e` runs them, and they need `pnpm apps:up` rather than
 * `pnpm broker:up`. Most drive a real Chromium; the ones whose pages need no
 * JavaScript use the fetch-based harness instead. ADR-0020 says how they are
 * driven and what they may rest on.
 */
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
    // The default report, then the suite's release and the Broker's commit
    // when the run failed.
    reporters: ["default", releaseReporter()],
  },
});
