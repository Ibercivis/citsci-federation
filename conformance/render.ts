/**
 * Renders `compose.yaml`, the template beside this file, for a release. Reads
 * `.env` and never `.env.local`: a release is public, and that file has the
 * credentials of the Identity Sources.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseEnv } from "node:util";

/** A `$` before the reference is Compose's escape, so that one is left alone. */
const REFERENCE = /(?<!\$)\$\{([A-Z0-9_]+)(?::[?-][^}]*)?\}/g;

export const SUPPLIED_AT_RUN = "CONFORMANCE_";

export function renderCompose(
  template: string,
  values: Readonly<Record<string, string | undefined>>,
): string {
  const missing = new Set<string>();
  const rendered = template.replace(REFERENCE, (reference, name: string) => {
    if (name.startsWith(SUPPLIED_AT_RUN)) return reference;
    const value = values[name];
    if (value === undefined || value === "") {
      missing.add(name);
      return reference;
    }
    return value;
  });
  if (missing.size > 0) {
    throw new Error(
      `No value for ${[...missing].join(", ")}: declare it in .env, or set ` +
        "it in the environment the release is rendered in.",
    );
  }
  return rendered;
}

export function renderRelease(images: {
  BROKER_IMAGE: string | undefined;
  RUNNER_IMAGE: string | undefined;
}): string {
  const root = join(import.meta.dirname, "..");
  const declared = parseEnv(readFileSync(join(root, ".env"), "utf8"));
  const template = readFileSync(
    join(import.meta.dirname, "compose.yaml"),
    "utf8",
  );
  return renderCompose(template, { ...declared, ...images });
}

if (import.meta.main) {
  process.stdout.write(
    renderRelease({
      BROKER_IMAGE: process.env.BROKER_IMAGE,
      RUNNER_IMAGE: process.env.RUNNER_IMAGE,
    }),
  );
}
