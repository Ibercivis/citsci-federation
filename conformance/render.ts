/**
 * Renders the compose file a Conformance Suite release publishes, from
 * `compose.yaml` beside this file:
 *
 *   BROKER_IMAGE=… RUNNER_IMAGE=… node conformance/render.ts > compose.yaml
 *
 * Every value the composition declares is written in from `.env`, the one
 * place that declares it (ADR-0001), and the two images from the environment,
 * each as `name:tag@digest`. Only `.env` is read: `.env.local`, where an
 * Identity Source's credentials live, never reaches a release.
 *
 * A `${CONFORMANCE_*}` is the application's to supply when it runs the suite,
 * and is left for compose to read then. Any other name left unresolved is a
 * failure, so a release never carries a value nobody declared.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseEnv } from "node:util";

/** `${NAME}`, `${NAME:?message}` or `${NAME:-default}`, not preceded by the
 *  `$` that escapes it. */
const REFERENCE = /(?<!\$)\$\{([A-Z0-9_]+)(?::[?-][^}]*)?\}/g;

const SUPPLIED_AT_RUN = "CONFORMANCE_";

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

/** The release's compose file: `compose.yaml` beside this file, rendered
 *  with `.env` and the two images given. */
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
