import { configDefaults, defineConfig } from "vitest/config";
import { PROXY_CA } from "./tests/proxy-ca.ts";

// The proxy's certificate authority (tests/proxy-ca.ts), which Node trusts
// only when told to. Node reads this variable once, as a process starts, so it
// is set here, before the workers below are forked and inherit it: a setup
// file would run inside a worker already started, too late. Set from the
// shell, the shell's value wins.
process.env.NODE_EXTRA_CA_CERTS ??= PROXY_CA;

export default defineConfig({
  test: {
    // Child processes, which is what carries the variable above into each
    // worker. Threads share the process this config was loaded in, which
    // started without it.
    pool: "forks",
    include: ["tests/**/*.test.ts"],
    // The browser tests need the whole composition and a Chromium, and have
    // their own config and command: `vitest.browser.config.ts`.
    exclude: [...configDefaults.exclude, "tests/browser/**"],
    // Every case here drives a real authorization code flow against a real
    // Broker: slower than a unit test, and not safe to interleave, because
    // several of them sign the same Identity in and out.
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 120_000,
  },
});
