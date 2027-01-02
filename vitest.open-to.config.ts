import { defineConfig } from "vitest/config";
import { WORKERS_THAT_TRUST_THE_PROXY } from "./tests/proxy-trust.ts";

// Why it is apart from `pnpm test`: `CODING_STANDARDS.md`.
export default defineConfig({
  test: {
    include: ["tests/open-to/**/*.test.ts"],
    pool: WORKERS_THAT_TRUST_THE_PROXY,
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 120_000,
  },
});
