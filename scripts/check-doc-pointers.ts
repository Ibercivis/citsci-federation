// Every pointer leads to the text it names (CODING_STANDARDS.md, "Comments").
// In a line of code or JSON, where a string can cite an ADR, it checks only the
// ADR number.
import { execFileSync } from "node:child_process";
import { lstatSync, readFileSync } from "node:fs";
import { brokenPointers } from "./doc-pointers.ts";

const files = new Map<string, string>();
const links = new Set<string>();
for (const path of execFileSync("git", ["ls-files", "-z"], {
  encoding: "utf8",
})
  .split("\0")
  .filter(Boolean)) {
  try {
    files.set(path, readFileSync(path, "utf8"));
    if (lstatSync(path).isSymbolicLink()) links.add(path); // CLAUDE.md is AGENTS.md
  } catch {
    continue; // listed by git, deleted in the working tree
  }
}

const problems = brokenPointers({ files, links });
if (problems.length > 0) {
  console.error("check-doc-pointers: these pointers lead to no text:");
  for (const problem of problems) console.error(`  ${problem}`);
  process.exit(1);
}
