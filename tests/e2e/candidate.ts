/**
 * Reads a Candidate from a descriptor file, for the released runner. The
 * application writes that file outside this repository, where no type checks
 * it, so this module checks it before any case is registered. `parts.ts` checks
 * its parts.
 */

import { access } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import type { BrokeredApp } from "./descriptor.ts";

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

/** An empty address would fail later as an invalid URL that names no field. */
const isWords = (value: unknown): boolean =>
  typeof value === "string" && value.trim() !== "";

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
