import { basename, extname } from "node:path";

export type Syntax = "slash" | "hash" | "env" | "xml" | "ftl";

export type Kind = "blank" | "code" | "comment" | "directive";

export interface Line {
  kind: Kind;
  text: string;
}

const SLASH_EXTENSIONS = new Set([
  ".ts",
  ".mts",
  ".mjs",
  ".js",
  ".java",
  ".css",
]);
const SLASH_FILES = new Set([
  ".oxlintrc.json",
  ".oxfmtrc.json",
  "tsconfig.json",
  "extensions.json",
]);
const HASH_EXTENSIONS = new Set([
  ".sh",
  ".yaml",
  ".yml",
  ".py",
  ".toml",
  ".conf",
]);
const BLOCK: Partial<Record<Syntax, { open: string; close: string }>> = {
  slash: { open: "/*", close: "*/" },
  xml: { open: "<!--", close: "-->" },
  ftl: { open: "<#--", close: "-->" },
};
const LINE: Partial<Record<Syntax, string>> = {
  slash: "//",
  hash: "#",
  env: "#",
};
// `# GOOGLE_CLIENT_ID=` is a setting to fill in, not a comment.
const UNSET_VALUE = /^# ?[A-Z][A-Z0-9_]*=\S*$/;
// Tool directives and licence tags are read by a tool, not by a person.
const NOT_PROSE = /^(#!|(#|\/\/)\s*(shellcheck|oxlint|eslint|@ts-)|.*SPDX-)/;

export function syntaxOf(path: string): Syntax | null {
  if (path.startsWith("docs/") || path === "pnpm-lock.yaml") return null;
  const name = basename(path).replace(/\.example$/, "");
  const extension = extname(name);
  if (SLASH_EXTENSIONS.has(extension) || SLASH_FILES.has(name)) return "slash";
  if (extension === ".xml") return "xml";
  if (extension === ".ftl") return "ftl";
  if (/^\.?env(\.|$)/.test(name)) return "env";
  if (
    HASH_EXTENSIONS.has(extension) ||
    name.startsWith("Dockerfile") ||
    name.endsWith(".Dockerfile") ||
    name.startsWith("Caddyfile") ||
    name === ".gitignore" ||
    name.endsWith(".dockerignore")
  )
    return "hash";
  return null;
}

export function classify(text: string, syntax: Syntax): Line[] {
  const block = BLOCK[syntax];
  const marker = LINE[syntax];
  const lines: Line[] = [];
  let inBlock = false;
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (line === "") {
      lines.push({ kind: "blank", text: line });
      continue;
    }
    const opens: boolean =
      !inBlock && block !== undefined && line.startsWith(block.open);
    const isComment =
      inBlock ||
      opens ||
      (marker !== undefined &&
        line.startsWith(marker) &&
        !(syntax === "env" && UNSET_VALUE.test(line)));
    if (block !== undefined && (inBlock || opens))
      inBlock = !line
        .slice(opens ? block.open.length : 0)
        .includes(block.close);
    const kind: Kind = !isComment
      ? "code"
      : NOT_PROSE.test(line)
        ? "directive"
        : "comment";
    lines.push({ kind, text: line });
  }
  return lines;
}
