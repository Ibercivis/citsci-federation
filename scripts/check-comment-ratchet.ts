// Comments may shrink and may not grow (CODING_STANDARDS.md, "Comments").
// Fails when an area's share of comment lines rises above
// `comment-ratchet.json`, or when the count of comment blocks longer than its
// `longBlockLines` rises. A fall is reported and left for somebody to record
// with `--update`.
//
//   node scripts/check-comment-ratchet.ts            # the gate
//   node scripts/check-comment-ratchet.ts --update   # record today's figures
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, extname } from "node:path";

interface Baseline {
  longBlockLines: number;
  longBlocks: number;
  areas: Record<string, number>;
}

const BASELINE = "scripts/comment-ratchet.json";
const ALL = "(all)";

type Syntax = "slash" | "hash";

const SLASH_EXTENSIONS = new Set([".ts", ".mts", ".mjs", ".js", ".java"]);
const SLASH_FILES = new Set([
  ".oxlintrc.json",
  ".oxfmtrc.json",
  "tsconfig.json",
]);
const HASH_EXTENSIONS = new Set([".sh", ".yaml", ".yml", ".py", ".toml"]);
// Tool directives and licence tags are read by a tool, not by a person.
const NOT_PROSE = /^(#!|(#|\/\/)\s*(shellcheck|oxlint|eslint|@ts-)|.*SPDX-)/;

function syntaxOf(path: string): Syntax | null {
  if (path.startsWith("docs/") || path === "pnpm-lock.yaml") return null;
  const name = basename(path);
  if (SLASH_EXTENSIONS.has(extname(path)) || SLASH_FILES.has(name))
    return "slash";
  if (
    HASH_EXTENSIONS.has(extname(path)) ||
    name.startsWith("Dockerfile") ||
    name.endsWith(".Dockerfile") ||
    name.startsWith("Caddyfile")
  )
    return "hash";
  return null;
}

// Two directories deep: `tests/e2e`, `broker/verified-email`, `scripts`.
function areaOf(path: string): string {
  const dir = dirname(path);
  return dir === "." ? "(root)" : dir.split("/").slice(0, 2).join("/");
}

interface Count {
  code: number;
  comment: number;
  blocks: number[];
}

function count(text: string, syntax: Syntax): Count {
  const result: Count = { code: 0, comment: 0, blocks: [] };
  let inBlock = false;
  let run = 0;
  const close = () => {
    if (run > 0) result.blocks.push(run);
    run = 0;
  };
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (line === "") {
      close();
      continue;
    }
    let isComment: boolean;
    if (syntax === "slash") {
      isComment = inBlock || line.startsWith("//") || line.startsWith("/*");
      if (!inBlock && line.startsWith("/*") && !line.slice(2).includes("*/"))
        inBlock = true;
      else if (inBlock && line.includes("*/")) inBlock = false;
    } else {
      isComment = line.startsWith("#");
    }
    if (isComment && NOT_PROSE.test(line)) {
      close();
      continue;
    }
    if (isComment) {
      result.comment += 1;
      run += 1;
    } else {
      result.code += 1;
      close();
    }
  }
  close();
  return result;
}

function measure(longBlockLines: number) {
  const files = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" })
    .split("\0")
    .filter(Boolean);
  const areas = new Map<string, { code: number; comment: number }>();
  let longBlocks = 0;
  for (const path of files) {
    const syntax = syntaxOf(path);
    if (syntax === null) continue;
    let text: string;
    try {
      text = readFileSync(path, "utf8");
    } catch {
      continue; // listed by git, deleted in the working tree
    }
    const c = count(text, syntax);
    longBlocks += c.blocks.filter((n) => n > longBlockLines).length;
    for (const key of [areaOf(path), ALL]) {
      const area = areas.get(key) ?? { code: 0, comment: 0 };
      area.code += c.code;
      area.comment += c.comment;
      areas.set(key, area);
    }
  }
  const shares: Record<string, number> = {};
  for (const [key, { code, comment }] of [...areas].toSorted(([a], [b]) =>
    a.localeCompare(b),
  )) {
    shares[key] = code + comment === 0 ? 0 : (100 * comment) / (code + comment);
  }
  return { shares, longBlocks };
}

const baseline: Baseline = JSON.parse(readFileSync(BASELINE, "utf8"));
const now = measure(baseline.longBlockLines);

if (process.argv.includes("--update")) {
  const areas: Record<string, number> = {};
  for (const [key, share] of Object.entries(now.shares))
    areas[key] = Math.ceil(share);
  const next: Baseline = {
    longBlockLines: baseline.longBlockLines,
    longBlocks: now.longBlocks,
    areas,
  };
  writeFileSync(BASELINE, `${JSON.stringify(next, null, 2)}\n`);
  console.log(`check-comment-ratchet: recorded in ${BASELINE}`);
  process.exit(0);
}

const grown: string[] = [];
const fallen: string[] = [];
for (const [key, share] of Object.entries(now.shares)) {
  // An area the baseline has not met yet is held to the whole repository's.
  const ceiling = baseline.areas[key] ?? baseline.areas[ALL] ?? 100;
  const shown = `${key}: ${share.toFixed(1)}% of lines are comments, recorded ${ceiling}%`;
  if (share > ceiling) grown.push(shown);
  else if (Math.ceil(share) < ceiling) fallen.push(shown);
}
if (now.longBlocks > baseline.longBlocks) {
  grown.push(
    `${now.longBlocks} comment blocks run past ${baseline.longBlockLines} lines, recorded ${baseline.longBlocks}`,
  );
} else if (now.longBlocks < baseline.longBlocks) {
  fallen.push(
    `${now.longBlocks} comment blocks run past ${baseline.longBlockLines} lines, recorded ${baseline.longBlocks}`,
  );
}

if (fallen.length > 0) {
  console.log(
    "check-comment-ratchet: lower than recorded, `--update` keeps it there:",
  );
  for (const line of fallen) console.log(`  ${line}`);
}
if (grown.length > 0) {
  console.error("check-comment-ratchet: comments grew past what is recorded:");
  for (const line of grown) console.error(`  ${line}`);
  console.error(
    "A why goes in the ADR or note that owns it, and the comment points there (CODING_STANDARDS.md, 'Comments').",
  );
  process.exit(1);
}
