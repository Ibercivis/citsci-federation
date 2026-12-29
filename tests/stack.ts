/**
 * The compose stack that is up. `pnpm broker:up` and `pnpm apps:up` run the
 * Broker in two different compose projects, so a case that reaches a
 * container asks this module which one it is looking at.
 */

import { execFileSync } from "node:child_process";
import { join } from "node:path";

/** Compose runs from here, so that it reads the `.env` beside the compose
 *  files. */
export const ROOT = join(import.meta.dirname, "..");

/**
 * Without `COMPOSE_PROFILES`. `.env` declares it as `${BROKER_MODE}`, and the
 * Node loader in `broker.ts` expands nothing, so compose would get the literal
 * as a profile name and refuse the project. Compose reads `.env` itself. Read
 * per call, because `.env` may load after this module.
 */
export function dockerEnv(): NodeJS.ProcessEnv {
  const { COMPOSE_PROFILES: _shadowed, ...env } = process.env;
  return env;
}

export interface Stack {
  /** Relative to ROOT. */
  files: ReadonlyArray<string>;
  recreate: string;
}

export const BROKER_ONLY: Stack = {
  files: ["compose.yaml"],
  recreate: "pnpm broker:reset",
};

export const COMPOSITION: Stack = {
  files: ["compose.yaml", "compose.apps.yaml"],
  recreate: "pnpm apps:reset",
};

export function docker(...args: string[]): string {
  return execFileSync("docker", args, {
    cwd: ROOT,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    env: dockerEnv(),
  });
}

export function compose(stack: Stack, ...args: string[]): string {
  return docker(
    "compose",
    ...stack.files.flatMap((file) => ["-f", file]),
    ...args,
  );
}

/** Every profile on: outside the modes that run the mail catcher, the
 *  composition is not a valid project, and compose refuses even to say that
 *  nothing is running. */
function composeInAnyMode(stack: Stack, ...args: string[]): string {
  return compose(stack, "--profile", "*", ...args);
}

function isRunning(stack: Stack, service: string): boolean {
  return (
    composeInAnyMode(
      stack,
      "ps",
      "--status",
      "running",
      "--quiet",
      service,
    ).trim() !== ""
  );
}

/** The Broker-only stack unless the composition is up: CI runs the Broker
 *  only. */
export function runningStack(): Stack {
  return isRunning(COMPOSITION, "keycloak") ? COMPOSITION : BROKER_ONLY;
}

/**
 * `exec`, never `run`: a `run` against a stack that is down starts what the
 * service waits on, and leaves a project behind under a name that a second
 * checkout of this repository shares (issue #106).
 */
export function inContainer(
  stack: Stack,
  service: string,
  script: string,
): string {
  if (!isRunning(stack, service)) {
    throw new Error(
      [
        `No container is running as ${service} in the stack ${stack.files.join(" and ")} declares, so there is nothing on the compose network to ask.`,
        `Bring it up with:  ${stack.recreate}`,
      ].join("\n"),
    );
  }
  return composeInAnyMode(stack, "exec", "-T", service, "sh", "-c", script);
}
