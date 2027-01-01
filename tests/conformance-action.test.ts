import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ACTION = readFileSync(
  join(import.meta.dirname, "..", "conformance", "action.yml"),
  "utf8",
);

/** The lines of the step with this name, up to the next step. The repository
 *  has no YAML parser, and this file's layout is its own. */
function linesOf(step: string): string[] {
  const lines = ACTION.split("\n");
  const named = lines.findIndex((line) => line.trim() === `- name: ${step}`);
  if (named < 0) throw new Error(`action.yml has no step "${step}".`);
  const next = lines.findIndex(
    (line, index) => index > named && /^\s*- (name|id):/.test(line),
  );
  return lines.slice(named + 1, next < 0 ? undefined : next);
}

/** The lines below `key:` that are indented deeper than it. */
function blockUnder(lines: string[], key: string): string[] | undefined {
  const at = lines.findIndex((line) => line.trim().startsWith(`${key}:`));
  if (at < 0) return undefined;
  const depth = /^\s*/.exec(lines[at] ?? "")?.[0].length ?? 0;
  const block: string[] = [];
  for (const line of lines.slice(at + 1)) {
    if (line.trim() !== "" && (/^\s*/.exec(line)?.[0].length ?? 0) <= depth) {
      break;
    }
    block.push(line);
  }
  return block;
}

/** A one-line `run:`, or a `run: |` block without its indentation. */
function runOf(step: string): string {
  const own = linesOf(step);
  const run = own.find((line) => /^\s*run:/.test(line));
  if (run === undefined) throw new Error(`The step "${step}" has no run.`);
  const inline = /^\s*run:\s*(.*)$/.exec(run)?.[1] ?? "";
  if (inline !== "|") return inline;
  const block = blockUnder(own, "run") ?? [];
  const indent = /^\s*/.exec(block[0] ?? "")?.[0] ?? "";
  return block.map((line) => line.slice(indent.length)).join("\n");
}

/** The step's `env:`, as written: each value is a `${{ }}` expression. */
function envOf(step: string): Record<string, string> {
  const block = blockUnder(linesOf(step), "env") ?? [];
  return Object.fromEntries(
    block
      .filter((line) => !/^\s*(#|$)/.test(line))
      .map((line) => {
        const pair = /^\s*([A-Z_]+):\s*(.*)$/.exec(line);
        if (!pair) throw new Error(`Not a NAME: value line in env: ${line}`);
        return [pair[1] ?? "", pair[2] ?? ""];
      }),
  );
}

/** The names under the Action's top-level `inputs:`. */
const INPUTS = new Set(
  (blockUnder(ACTION.split("\n"), "inputs") ?? [])
    .map((line) => /^ {2}([a-z-]+):\s*$/.exec(line)?.[1])
    .filter((name) => name !== undefined),
);

interface Run {
  /** What the workflow gives the Action. An input it leaves out is "", as
   *  every input of this Action defaults to "" or is required. */
  inputs: Record<string, string>;
  /** What the step `fetch` wrote to its outputs. */
  fetch: Record<string, string>;
}

/** What the runner puts in place of one `${{ }}` expression. */
function evaluate(expression: string, run: Run): string {
  const inner = /^\$\{\{\s*(.+?)\s*\}\}$/.exec(expression)?.[1];
  const input = /^inputs\.([a-z-]+)$/.exec(inner ?? "")?.[1];
  if (input !== undefined) {
    if (!INPUTS.has(input)) {
      throw new Error(`The Action declares no input "${input}".`);
    }
    return run.inputs[input] ?? "";
  }
  const output = /^steps\.fetch\.outputs\.([a-z]+)$/.exec(inner ?? "")?.[1];
  if (output !== undefined) return run.fetch[output] ?? "";
  throw new Error(`The test cannot evaluate ${expression}.`);
}

const pairsIn = (text: string): Record<string, string> =>
  Object.fromEntries(
    text
      .split("\n")
      .filter((line) => line !== "")
      .map((line): [string, string] => {
        const eq = line.indexOf("=");
        if (eq < 0) throw new Error(`Expected NAME=VALUE, got: ${line}`);
        return [line.slice(0, eq), line.slice(eq + 1)];
      }),
  );

/** As a composite step runs it: `bash -e -o pipefail`, with the step's env
 *  read from action.yml and evaluated for this run. */
function runStep(
  step: string,
  run: Run,
  environment: Record<string, string>,
): string {
  const env = Object.fromEntries(
    Object.entries(envOf(step)).map(([name, value]) => [
      name,
      evaluate(value, run),
    ]),
  );
  return execFileSync(
    "bash",
    ["--noprofile", "--norc", "-e", "-o", "pipefail", "-c", runOf(step)],
    {
      encoding: "utf8",
      env: { PATH: process.env.PATH, ...environment, ...env },
    },
  );
}

function startWith(inputs: Record<string, string>): Record<string, string> {
  const run: Run = {
    inputs: { switch: "open", start: "env", ...inputs },
    fetch: { ca: "/ca" },
  };
  const directory = mkdtempSync(join(tmpdir(), "conformance-action-"));
  try {
    const GITHUB_ENV = join(directory, "env");
    writeFileSync(GITHUB_ENV, "");
    runStep("Give the candidate's addresses to the steps below", run, {
      GITHUB_ENV,
    });
    const given = pairsIn(readFileSync(GITHUB_ENV, "utf8"));
    return pairsIn(runStep("Start the application", run, given));
  } finally {
    rmSync(directory, { recursive: true });
  }
}

describe("the Action starts the application", () => {
  // `docs/broker/clients.md`, "Two clients for a Candidate not yet
  // integrated": the workflow gives the addresses once, as inputs.
  it("gives it the candidate's addresses, when the workflow gives them", () => {
    const env = startWith({
      "candidate-base-url": "http://localhost:3050",
      "candidate-redirect-uri": "http://localhost:3050/callback",
    });

    expect(env).toMatchObject({
      CONFORMANCE_CA: "/ca",
      CONFORMANCE_SWITCH: "open",
      CONFORMANCE_CANDIDATE_BASE_URL: "http://localhost:3050",
      CONFORMANCE_CANDIDATE_REDIRECT_URI: "http://localhost:3050/callback",
    });
  });

  // An application with its own client gives neither, and its start script
  // must not read an empty address as one that the workflow gave.
  it("sets neither address when the workflow gives none", () => {
    const env = startWith({});

    expect(env).not.toHaveProperty("CONFORMANCE_CANDIDATE_BASE_URL");
    expect(env).not.toHaveProperty("CONFORMANCE_CANDIDATE_REDIRECT_URI");
  });
});
