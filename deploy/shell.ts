// Commands run with no shell in between, as cmd`...` writes them. The deploy
// and a laptop each say where what a command prints goes: the deploy into its
// private log, a laptop onto the terminal.
import { spawnSync } from "node:child_process";
import { cmd, type Value } from "./command.ts";
import type { Output } from "./session.ts";
import type { Runner } from "./steps.ts";

/** Where each kind of output goes: a file descriptor, or the terminal, or nowhere. */
export interface Streams {
  /** What a command prints that nobody is shown. */
  readonly hidden: "ignore" | number;
  /** What a command prints for somebody to read. */
  readonly shown: "inherit" | number;
  /** Every error a command prints. */
  readonly errors: "inherit" | number;
}

/** A Runner whose environment can be replaced, call by call. */
export type EnvRunner = (
  command: readonly string[],
  how: Parameters<Runner>[1] & {
    readonly env?: NodeJS.ProcessEnv | undefined;
  },
) => ReturnType<Runner>;

export function runner(streams: Streams, env?: NodeJS.ProcessEnv): EnvRunner {
  return ([command, ...args], { input, output, env: replaced }) => {
    const stdout = output === "read" ? "pipe" : streams[output];
    const result = spawnSync(command!, args, {
      stdio: [input === undefined ? "ignore" : "pipe", stdout, streams.errors],
      env: replaced ?? env ?? process.env,
      maxBuffer: 256 * 1024 * 1024,
      encoding: "utf8",
      ...(input === undefined ? {} : { input }),
    });
    return { status: result.status, stdout: result.stdout ?? "" };
  };
}

/** Written to its standard input, or its environment replaced. */
export interface Extra {
  readonly input?: string;
  readonly env?: NodeJS.ProcessEnv;
}

/** The deploy's commands, with what they print in its private log. */
export interface Shell extends Output {
  readonly run: EnvRunner;
  /**
   * Runs a step of the deploy, and ends the deploy with `failure` if it
   * fails, as `set -e` did.
   */
  readonly must: (
    command: readonly string[],
    failure: string,
    extra?: Extra,
  ) => void;
  /**
   * Whether the command succeeded: a question, for the commands whose
   * failure is an answer. A step of the deploy is a `must`.
   */
  readonly succeeds: (command: readonly string[], extra?: Extra) => boolean;
  /** Its standard output, or undefined when it failed. */
  readonly read: (
    command: readonly string[],
    extra?: Extra,
  ) => string | undefined;
  /** git's output, trimmed: git`-C apps/${folder} rev-parse HEAD`. */
  readonly git: (
    strings: TemplateStringsArray,
    ...values: Value[]
  ) => string | undefined;
}

export function shellOf(
  output: Output & { readonly logFd: number },
  env: NodeJS.ProcessEnv,
): Shell {
  const log = output.logFd;
  const run = runner({ hidden: log, shown: log, errors: log }, env);
  const quietly = (command: readonly string[], extra: Extra = {}) =>
    run(command, { ...extra, output: "hidden" });
  const read = (command: readonly string[], extra: Extra = {}) => {
    const result = run(command, { ...extra, output: "read" });
    return result.status === 0 ? result.stdout : undefined;
  };
  return {
    note: output.note,
    say: output.say,
    die: output.die,
    refuse: output.refuse,
    run,
    must: (command, failure, extra) => {
      if (quietly(command, extra).status !== 0) output.die(failure);
    },
    succeeds: (command, extra) => quietly(command, extra).status === 0,
    read,
    git: (strings, ...values) =>
      read(["git", ...cmd(strings, ...values)])?.trim(),
  };
}
