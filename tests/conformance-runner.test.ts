/** A bump of `package.json` alone leaves the runner looking for a browser its
 *  image does not have. Without this case, that shows only when a release is
 *  built. */

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";

const ROOT = join(import.meta.dirname, "..");

it("builds the runner on the Playwright image of the version package.json pins", async () => {
  const pkg: { devDependencies: Record<string, string> } = JSON.parse(
    await readFile(join(ROOT, "package.json"), "utf8"),
  );
  const dockerfile = await readFile(
    join(ROOT, "conformance/runner.Dockerfile"),
    "utf8",
  );
  const base = /^FROM mcr\.microsoft\.com\/playwright:v([\d.]+)-/m.exec(
    dockerfile,
  );
  expect(base?.[1], "the runner's base image").toBe(
    pkg.devDependencies.playwright,
  );
});
