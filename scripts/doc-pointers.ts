import { dirname, join, normalize } from "node:path";
import { classify, syntaxOf, type Syntax } from "./comment-lines.ts";

export interface Passage {
  path: string;
  line: number;
  text: string;
  source: "comment" | "code" | "markdown";
}

export interface Repo {
  files: ReadonlyMap<string, string>;
  links?: ReadonlySet<string>;
}

const ADR_FILE = /^docs\/adr\/(\d{4})-[^/]+\.md$/;
const ADR = /ADR-(\d{4})/g;
const MD_PATH = /(?<![\w./-])((?:[\w.-]+\/)*[\w.-]+\.md)(?![\w-])/g;
// A path inside a command, such as `cat > docs/notes/x.md`, is an example.
const CODE_SPAN = /`[^`]*`/g;
const QUOTED = /^`?[,:]?\s*\(?"([^"]+)"/;
// The number that the cases of this check use for an ADR that does not exist.
const INVENTED = { path: "tests/doc-pointers.test.ts", number: "0099" };
const RETIRED = /^(Superseded by ADR-\d{4}|Withdrawn:)/;

const MARKER: Record<Syntax, RegExp> = {
  slash: /^(\/\*\*?|\*\/|\*|\/\/+)\s?/,
  hash: /^#+\s?/,
};

function collapse(text: string): string {
  return text.replace(/[“”]/g, '"').replace(/\s+/g, " ").trim();
}

// Emphasis marks differ between a Markdown passage and a quote of it.
function flatten(text: string): string {
  return collapse(text).replace(/[*_]/g, "");
}

function codeLine(path: string, index: number, text: string): Passage {
  return { path, line: index + 1, text, source: "code" };
}

function blocks(path: string, text: string): Passage[] {
  const syntax = syntaxOf(path);
  if (syntax !== null) {
    const passages: Passage[] = [];
    let start = 0;
    let run: string[] = [];
    const close = () => {
      if (run.length > 0)
        passages.push({
          path,
          line: start,
          text: run.join(" "),
          source: "comment",
        });
      run = [];
    };
    classify(text, syntax).forEach((line, index) => {
      if (line.kind !== "comment") {
        close();
        passages.push(codeLine(path, index, line.text));
        return;
      }
      if (run.length === 0) start = index + 1;
      run.push(line.text.replace(MARKER[syntax], "").replace(/\*\/$/, ""));
    });
    close();
    return passages;
  }
  if (path.endsWith(".json"))
    return text.split("\n").map((line, index) => codeLine(path, index, line));
  if (!path.endsWith(".md") || path.startsWith("docs/notes/")) return [];
  const passages: Passage[] = [];
  let start = 0;
  let run: string[] = [];
  text.split("\n").forEach((line, index) => {
    if (line.trim() === "") {
      if (run.length > 0)
        passages.push({
          path,
          line: start,
          text: run.join(" "),
          source: "markdown",
        });
      run = [];
      return;
    }
    if (run.length === 0) start = index + 1;
    run.push(line);
  });
  if (run.length > 0)
    passages.push({
      path,
      line: start,
      text: run.join(" "),
      source: "markdown",
    });
  return passages;
}

export function passagesOf(files: ReadonlyMap<string, string>): Passage[] {
  return [...files].flatMap(([path, text]) => blocks(path, text));
}

function adrFiles(files: ReadonlyMap<string, string>): Map<string, string> {
  const adrs = new Map<string, string>();
  for (const path of files.keys()) {
    const number = ADR_FILE.exec(path)?.[1];
    if (number !== undefined) adrs.set(number, path);
  }
  return adrs;
}

// What an ADR says once it is retired: the line after its title, if that
// line is a `Superseded by` or `Withdrawn:` line.
export function retirement(text: string): string | undefined {
  const body = text
    .split("\n")
    .filter((line) => line.trim() !== "" && !line.startsWith("# "));
  const first = body[0]?.trim();
  return first !== undefined && RETIRED.test(first) ? first : undefined;
}

function quoted(text: string, after: number): string | undefined {
  const phrase = QUOTED.exec(text.slice(after))?.[1];
  return phrase?.replace(/(\.\.\.|…)$/, "").trim();
}

function resolve(
  path: string,
  from: string,
  files: ReadonlyMap<string, string>,
) {
  const near = normalize(join(dirname(from), path));
  for (const candidate of path.includes("/") ? [path, near] : [near, path])
    if (files.has(candidate)) return candidate;
  return undefined;
}

export function brokenPointers(repo: Repo): string[] {
  const adrs = adrFiles(repo.files);
  const problems: string[] = [];
  for (const passage of passagesOf(repo.files)) {
    if (repo.links?.has(passage.path)) continue;
    const text = collapse(passage.text);
    const where = `${passage.path}:${passage.line}`;
    const ownRetirement =
      ADR_FILE.test(passage.path) &&
      retirement(repo.files.get(passage.path) ?? "") !== undefined;
    const checkPhrase = (target: string, name: string, end: number) => {
      const phrase = quoted(text, end);
      if (phrase === undefined) return;
      if (!flatten(repo.files.get(target) ?? "").includes(flatten(phrase)))
        problems.push(`${where}: ${name} does not contain "${phrase}"`);
    };

    for (const match of text.matchAll(ADR)) {
      const number = match[1] ?? "";
      const target = adrs.get(number);
      const name = `ADR-${number}`;
      if (
        passage.source === "code" &&
        passage.path === INVENTED.path &&
        number === INVENTED.number
      )
        continue;
      if (target === undefined) {
        problems.push(`${where}: ${name} is not in docs/adr/`);
        continue;
      }
      const retired = retirement(repo.files.get(target) ?? "");
      if (retired !== undefined && !ownRetirement) {
        problems.push(`${where}: ${name} is retired: "${retired}"`);
        continue;
      }
      if (passage.source !== "code")
        checkPhrase(target, name, match.index + match[0].length);
    }
    if (passage.source === "code") continue;

    const withoutCommands = text.replace(CODE_SPAN, (span) =>
      span.includes(" ") ? " ".repeat(span.length) : span,
    );
    for (const match of withoutCommands.matchAll(MD_PATH)) {
      const path = match[1] ?? "";
      const end = match.index + match[0].length;
      const target = resolve(path, passage.path, repo.files);
      if (target === undefined) {
        const cited =
          passage.source === "comment" || quoted(text, end) !== undefined;
        if (cited && path.includes("/"))
          problems.push(`${where}: ${path} does not exist`);
        continue;
      }
      checkPhrase(target, path, end);
    }
  }
  return problems;
}
