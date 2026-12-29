import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { ROOT, compose, runningStack } from "../stack.ts";

export const EVERYONE = "everyone";

/** As the operator does it: the setting changes, and Compose starts the
 *  Keycloak container again over the same database. */
export function openTheBrokerTo(who: string): void {
  process.env.BROKER_OPEN_TO = who;
  compose(runningStack(), "up", "-d", "--wait", "--no-deps", "keycloak");
}

/** What a second Keycloak container logs when it refuses to start. */
export async function refusalToStart(who: string): Promise<string> {
  const { COMPOSE_PROFILES: _shadowed, ...env } = process.env;
  try {
    await promisify(execFile)(
      "docker",
      [
        "compose",
        "run",
        "--rm",
        "--no-deps",
        "-T",
        "-e",
        `BROKER_OPEN_TO=${who}`,
        "keycloak",
      ],
      { cwd: ROOT, env, timeout: 60_000, maxBuffer: 16 * 1024 * 1024 },
    );
  } catch (cause) {
    const { code, stdout, stderr } = cause as {
      code?: number | null;
      stdout: string;
      stderr: string;
    };
    if (typeof code === "number") return `${stdout}${stderr}`;
    throw new Error(`Keycloak was still running with "${who}".`, { cause });
  }
  throw new Error(`Keycloak stopped without an error with "${who}".`);
}
