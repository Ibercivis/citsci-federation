// scripts/checkout-apps.sh takes its repositories from deploy/apps.ts: the
// composition's on a laptop, and whatever the deploy hands it on staging.
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  copyFileSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { apps } from "../apps.ts";
import { ROOT, scratch } from "./fixtures.ts";

/** What `git clone` was asked for, one `folder|remote` per line. */
function clonedBy(args: string[], input = "") {
  const dir = scratch();
  for (const file of [
    "scripts/checkout-apps.sh",
    "deploy/apps.ts",
    "deploy/node.sh",
  ]) {
    mkdirSync(join(dir, file, ".."), { recursive: true });
    copyFileSync(join(ROOT, file), join(dir, file));
  }
  writeFileSync(join(dir, "package.json"), '{ "type": "module" }\n');
  const bin = join(dir, "bin");
  mkdirSync(bin);
  const clones = join(dir, "clones");
  writeFileSync(clones, "");
  // `git clone --quiet --branch federation REMOTE PATH`
  writeFileSync(
    join(bin, "git"),
    `#!/bin/sh\n[ "$1" = clone ] && printf '%s|%s\\n' "$(basename "$6")" "$5" >>${clones}\n`,
  );
  chmodSync(join(bin, "git"), 0o755);
  const result = spawnSync(join(dir, "scripts/checkout-apps.sh"), args, {
    env: { PATH: `${bin}:${process.env["PATH"]}` },
    input,
    encoding: "utf8",
  });
  return { status: result.status, cloned: readFileSync(clones, "utf8") };
}

const listOf = (kind: "composition" | "outside") =>
  apps
    .filter((app) => app.kind === kind)
    .flatMap((app) => app.repositories)
    .map(({ folder, remote }) => `${folder}|${remote}\n`)
    .join("");

describe("checkout-apps.sh", () => {
  it("checks out the composition's repositories on a laptop", () => {
    expect(clonedBy([])).toEqual({ status: 0, cloned: listOf("composition") });
  });

  it("checks out what it is handed", () => {
    const list = listOf("outside");
    expect(clonedBy(["--stdin"], list)).toEqual({
      status: 0,
      cloned: list,
    });
  });

  it("refuses an argument it does not know", () => {
    expect(clonedBy(["--list"]).status).toBe(2);
  });
});
