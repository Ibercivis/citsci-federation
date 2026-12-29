import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { ROOT, compose, dockerEnv, runningStack } from "../stack.ts";

export const EVERYONE = "everyone";

export const NOTHING_SET = "";

/** As the operator does it: the setting changes, and Compose starts the
 *  Keycloak container again over the same database. */
export function openTheBrokerTo(who: string): void {
  process.env.BROKER_OPEN_TO = who;
  compose(runningStack(), "up", "-d", "--wait", "--no-deps", "keycloak");
}

/** What a second Keycloak container logs when it refuses to start. `run`,
 *  because `exec` cannot start one, and `--no-deps` leaves nothing behind. */
export async function refusalToStart(
  who: string,
  mode = "testing",
): Promise<string> {
  try {
    await promisify(execFile)(
      "docker",
      [
        "compose",
        ...runningStack().files.flatMap((file) => ["-f", file]),
        "run",
        "--rm",
        "--no-deps",
        "-T",
        "-e",
        `BROKER_OPEN_TO=${who}`,
        "-e",
        `BROKER_MODE=${mode}`,
        "keycloak",
      ],
      {
        cwd: ROOT,
        env: dockerEnv(),
        timeout: 60_000,
        maxBuffer: 16 * 1024 * 1024,
      },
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
