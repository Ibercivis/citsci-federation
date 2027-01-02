/** Which compose project is up: `pnpm broker:up` and `pnpm apps:up` run the
 *  Broker in two different ones. */

import { execFileSync } from "node:child_process";
import { join } from "node:path";

/** Compose reads the `.env` of the folder it runs from. */
export const ROOT = join(import.meta.dirname, "..");

export interface Stack {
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
  });
}

export function compose(stack: Stack, ...args: string[]): string {
  return docker(
    "compose",
    ...stack.files.flatMap((file) => ["-f", file]),
    ...args,
  );
}

/** Every profile on: without the mail catcher's, the composition is not a
 *  valid project, and compose refuses every command. */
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

export function runningStack(): Stack {
  return isRunning(COMPOSITION, "keycloak") ? COMPOSITION : BROKER_ONLY;
}

/** `exec`, never `run`: on a stack that is down, `run` starts services and
 *  leaves a project that another checkout shares (issue #106). */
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
