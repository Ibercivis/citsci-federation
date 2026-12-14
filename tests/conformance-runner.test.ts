/**
 * The runner image's browser is the one its Playwright drives. Playwright's
 * own image carries the browser of one Playwright version, and a bump of
 * `package.json` alone leaves the runner looking for a browser it lacks,
 * which fails only once a release is in somebody's CI. Needs neither the
 * Broker nor a browser.
 */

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
