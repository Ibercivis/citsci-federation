import { configDefaults, defineConfig } from "vitest/config";
import { PROXY_CA } from "./tests/proxy-ca.ts";

// The proxy's certificate authority (tests/proxy-ca.ts). Node reads this
// variable once, as a process starts, so it is set here, before the workers are
// forked: a setup file runs inside a worker already started, too late.
process.env.NODE_EXTRA_CA_CERTS ??= PROXY_CA;

export default defineConfig({
  test: {
    // Forked workers inherit the variable above. Threads share this process,
    // which started without it.
    pool: "forks",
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
