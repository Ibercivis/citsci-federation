// Every pointer leads to the text it names (CODING_STANDARDS.md, "Comments").
// In a line of code or JSON, where a string can cite an ADR, it checks only the
// ADR number.
import { lstatSync } from "node:fs";
import { brokenPointers } from "./doc-pointers.ts";
import { trackedFiles } from "./tracked-files.ts";

const files = trackedFiles();
// CLAUDE.md is a link to AGENTS.md.
const links = new Set(
  [...files.keys()].filter((path) => lstatSync(path).isSymbolicLink()),
);

const problems = brokenPointers({ files, links });
if (problems.length > 0) {
  console.error("check-doc-pointers: these pointers lead to no text:");
  for (const problem of problems) console.error(`  ${problem}`);
  process.exit(1);
}
