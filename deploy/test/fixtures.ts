import { execFile } from "node:child_process";
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseEnv, promisify } from "node:util";
import { type OutsideApp, outsideApps } from "../apps.ts";
import * as compose from "../compose.ts";

export const ROOT = new URL("../../", import.meta.url).pathname;

export const read = (path: string): string =>
  readFileSync(join(ROOT, path), "utf8");

export const scratch = (): string =>
  mkdtempSync(join(tmpdir(), "deploy-check-"));

/**
 * A complete env file: deploy/env.staging.example with every empty value
 * filled in, as its lines.
 */
export function goodEnvLines(): string[] {
  return read("deploy/env.staging.example")
    .split("\n")
    .map((line, index) => {
      if (line.startsWith("MAILPIT_PASSWORD_HASH=")) {
        return "MAILPIT_PASSWORD_HASH='$2a$14$abcdefghijklmnopqrstuv'";
      }
      if (line.startsWith("STAGING_PROXY_PORT="))
        return "STAGING_PROXY_PORT=8099";
      const empty = /^([A-Z_]+)=$/.exec(line);
      if (empty) {
        return `${empty[1]}=generated-for-the-check-${index + 1}-0123456789`;
      }
      return line;
    });
}

export const goodEnv = (): Record<string, string> =>
  parseEnv(goodEnvLines().join("\n")) as Record<string, string>;

/**
 * Writes an env file, `chmod 600`: the deploy refuses one others can read,
 * and a case would otherwise be refused for that instead of its own reason.
 */
export function writeEnv(path: string, lines: readonly string[]): string {
  writeFileSync(path, `${lines.join("\n")}\n`);
  chmodSync(path, 0o600);
  return path;
}

/** The good lines with one value changed, or removed when `value` is undefined. */
export function withValue(name: string, value?: string): string[] {
  const lines = goodEnvLines().filter((line) => !line.startsWith(`${name}=`));
  return value === undefined ? lines : [...lines, `${name}=${value}`];
}

const run = promisify(execFile);

/**
 * `docker` with these arguments, from the repository root, in a clean
 * environment: Compose prefers the shell's values to the env file's, and this
 * is about the file.
 */
export async function docker(
  args: readonly string[],
  extra: Readonly<Record<string, string>> = {},
): Promise<string | undefined> {
  try {
    const { stdout } = await run("docker", args, {
      cwd: ROOT,
      env: { PATH: process.env["PATH"], HOME: process.env["HOME"], ...extra },
      maxBuffer: 64 * 1024 * 1024,
    });
    return stdout;
  } catch {
    return undefined;
  }
}

/**
 * The variables of a Linux host that has the Node deploy/node.sh pins already
 * installed: `uname` answers Linux, and the pinned Node is this one.
 */
export function pinnedNodeHost(dir: string) {
  const version = /^version=(\S+)$/m.exec(read("deploy/node.sh"))?.[1];
  const bin = join(dir, "linux-bin");
  mkdirSync(bin, { recursive: true });
  writeFileSync(join(bin, "uname"), "#!/bin/sh\necho Linux x86_64\n");
  chmodSync(join(bin, "uname"), 0o755);
  const data = join(dir, "data");
  const node = join(data, "citsci-deploy", `node-${version}-linux-x64`, "bin");
  mkdirSync(node, { recursive: true });
  symlinkSync(process.execPath, join(node, "node"));
  return { PATH: `${bin}:${process.env["PATH"]}`, XDG_DATA_HOME: data };
}

/** The stand-in for an application's own compose file. */
export const standIn = (app: OutsideApp): string =>
  join(ROOT, "deploy/test/stand-ins", `${app.name}.yaml`);

/** Every configuration the deploy renders, from one env file. */
export async function renderAll(envFile: string) {
  const [development, staging, ...outside] = await Promise.all([
    docker([...compose.development(), ...compose.CONFIG], {
      BROKER_MODE: "demo",
    }),
    docker([...compose.composition(envFile), ...compose.CONFIG]),
    ...outsideApps.map((app) =>
      docker([
        ...compose.outside(envFile, app, standIn(app)),
        ...compose.CONFIG,
      ]),
    ),
  ]);
  return { development, staging, outside };
}
