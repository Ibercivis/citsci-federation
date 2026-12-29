// Prints every comment block that has a line added between two commits.
//
//   node scripts/added-comments.ts [base] [head]    # origin/main and HEAD
import { execFileSync } from "node:child_process";
import { classify, syntaxOf } from "./comment-lines.ts";

const [base = "origin/main", head = "HEAD"] = process.argv.slice(2);

const git = (...args: string[]): string =>
  execFileSync("git", args, {
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
    stdio: ["ignore", "pipe", "inherit"],
  });

function addedLines(diff: string): Map<string, Set<number>> {
  const added = new Map<string, Set<number>>();
  let current = new Set<number>();
  let contentLeft = 0;
  for (const line of diff.split("\n")) {
    if (contentLeft > 0 && /^[-+]/.test(line)) {
      contentLeft -= 1;
      continue;
    }
    const file = /^\+\+\+ b\/([^\t]*)/.exec(line);
    if (file?.[1] !== undefined) {
      current = new Set();
      added.set(file[1], current);
      continue;
    }
    const hunk = /^@@ -\d+(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(line);
    if (hunk === null) continue;
    const start = Number(hunk[2]);
    const count = Number(hunk[3] ?? 1);
    contentLeft = Number(hunk[1] ?? 1) + count;
    for (let n = start; n < start + count; n++) current.add(n);
  }
  return added;
}

function blocksWith(added: Set<number>, text: string, path: string): string[] {
  const syntax = syntaxOf(path);
  if (syntax === null) return [];
  const kinds = classify(text, syntax).map(({ kind }) => kind);
  const blocks: string[] = [];
  let start = 0;
  for (let n = 1; n <= kinds.length + 1; n++) {
    if (kinds[n - 1] === "comment") {
      if (start === 0) start = n;
      continue;
    }
    if (start === 0) continue;
    let fresh = 0;
    for (let line = start; line < n; line++) if (added.has(line)) fresh += 1;
    if (fresh > 0) blocks.push(`${path}:${start}-${n - 1} (${fresh} added)`);
    start = 0;
  }
  return blocks;
}

const diff = git(
  "-c",
  "core.quotePath=false",
  "diff",
  "--no-color",
  "--no-ext-diff",
  "--unified=0",
  "--find-renames",
  "--src-prefix=a/",
  "--dst-prefix=b/",
  `${base}...${head}`,
);
for (const [path, added] of addedLines(diff)) {
  if (syntaxOf(path) === null) continue;
  const text = git("show", `${head}:${path}`);
  for (const block of blocksWith(added, text, path)) console.log(block);
}
