import { basename, extname } from "node:path";

export type Syntax = "slash" | "hash";

export type Kind = "blank" | "code" | "comment" | "directive";

export interface Line {
  kind: Kind;
  text: string;
}

const SLASH_EXTENSIONS = new Set([".ts", ".mts", ".mjs", ".js", ".java"]);
const SLASH_FILES = new Set([
  ".oxlintrc.json",
  ".oxfmtrc.json",
  "tsconfig.json",
]);
const HASH_EXTENSIONS = new Set([".sh", ".yaml", ".yml", ".py", ".toml"]);
// Tool directives and licence tags are read by a tool, not by a person.
const NOT_PROSE = /^(#!|(#|\/\/)\s*(shellcheck|oxlint|eslint|@ts-)|.*SPDX-)/;

export function syntaxOf(path: string): Syntax | null {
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

export function classify(text: string, syntax: Syntax): Line[] {
  const lines: Line[] = [];
  let inBlock = false;
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (line === "") {
      lines.push({ kind: "blank", text: line });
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
    const kind: Kind = !isComment
      ? "code"
      : NOT_PROSE.test(line)
        ? "directive"
        : "comment";
    lines.push({ kind, text: line });
  }
  return lines;
}
