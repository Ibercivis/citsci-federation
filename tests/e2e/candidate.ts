/**
 * A Candidate read from a descriptor file: how the published runner learns
 * which application it checks. The file is the application's, written outside
 * this repository and held by no type, so what it exports is checked here
 * before any case is registered. The parts are not: `parts.ts` reports a part
 * the descriptor neither gives nor declares absent as a failing case.
 */

import { access } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import type { BrokeredApp } from "./descriptor.ts";

// Held to `BrokeredApp`, so a field renamed there is a type error here rather
// than a check of a name nothing has any more.
const STRINGS = [
  "name",
  "base",
  "signInPath",
  "profilePath",
] as const satisfies readonly (keyof BrokeredApp)[];
const FUNCTIONS = [
  "ibercivisOffer",
  "arrive",
  "personIdentifier",
  "pressSignOut",
] as const satisfies readonly (keyof BrokeredApp)[];

/** Words, not blank: an empty address fails later as an invalid URL that
 *  names no field. */
const isWords = (value: unknown): boolean =>
  typeof value === "string" && value.trim() !== "";

/** Imports the descriptor at `path` and returns the Candidate it exports by
 *  default. Fails, naming the file, when there is none or it lacks any of
 *  what every Candidate has. */
export async function loadCandidate(path: string): Promise<BrokeredApp> {
  const file = resolve(path);
  try {
    await access(file);
  } catch (cause) {
    throw new Error(`No descriptor at ${file}.`, { cause });
  }
  const module: { default?: unknown } = await import(pathToFileURL(file).href);
  const candidate = module.default;
  if (candidate === undefined) {
    throw new Error(
      `The descriptor at ${file} has no default export: it exports the ` +
        "Candidate by default.",
    );
  }
  if (typeof candidate !== "object" || candidate === null) {
    throw new Error(
      `The descriptor at ${file} exports ${candidate === null ? "null" : `a ${typeof candidate}`} ` +
        "by default, not a Candidate.",
    );
  }
  if (Array.isArray(candidate)) {
    throw new Error(
      `The descriptor at ${file} exports a list by default, not a Candidate.`,
    );
  }
  const fields = candidate as Record<string, unknown>;
  const missing = [
    ...STRINGS.filter((name) => !isWords(fields[name])),
    ...FUNCTIONS.filter((name) => typeof fields[name] !== "function"),
  ];
  if (missing.length > 0) {
    throw new Error(
      `The descriptor at ${file} lacks what every Candidate has: ` +
        `${missing.join(", ")}.`,
    );
  }
  return candidate as BrokeredApp;
}
