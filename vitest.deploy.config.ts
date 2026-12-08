import { defineConfig } from "vitest/config";

// The staging deploy's tests, which `pnpm deploy:check` runs. They need Docker
// to render the configuration, and no Broker.
export default defineConfig({
  test: {
    include: ["deploy/test/**/*.test.ts"],
    testTimeout: 120_000,
    hookTimeout: 120_000,
  },
});
