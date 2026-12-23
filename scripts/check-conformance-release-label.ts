/**
 * Requires or refuses the release label of a pull request
 * (`docs/agents/brokered-app-integration.md`, "Releasing the Conformance
 * Suite"). Reads the changed paths from stdin and the labels from `PR_LABELS`.
 */

import { readFileSync } from "node:fs";
import { checkReleaseLabels } from "./conformance-version.ts";

function parseLabels(raw: string | undefined): string[] {
  if (!raw || raw.trim() === "") return [];
  const parsed: unknown = JSON.parse(raw);
  if (
    !Array.isArray(parsed) ||
    !parsed.every((item): item is string => typeof item === "string")
  ) {
    throw new Error("PR_LABELS must be a JSON array of label names.");
  }
  return parsed;
}

const files = readFileSync(0, "utf8")
  .split(/\r?\n/)
  .map((line) => line.trim())
  .filter((line) => line.length > 0);
const labels = parseLabels(process.env.PR_LABELS);

const result = checkReleaseLabels(files, labels);
if (!result.ok) {
  process.stderr.write(`${result.message}\n`);
  process.exit(1);
}

if (result.bump === null) {
  process.stdout.write(
    "No changes under broker/, conformance/ or tests/; no release label needed.\n",
  );
} else {
  process.stdout.write(
    `Release label checks out: merging this pull request will cut a ${result.bump} Conformance Suite release.\n`,
  );
}
