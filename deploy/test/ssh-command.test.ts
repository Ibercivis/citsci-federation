// What CI's SSH key may ask the host for: deploy/ssh-command.sh, beside a
// deploy.ts that says what it was given.
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { pinnedNodeHost, ROOT, scratch } from "./fixtures.ts";

const key = scratch();
mkdirSync(join(key, "deploy"));
for (const file of ["ssh-command.sh", "deploy.sh", "node.sh"]) {
  copyFileSync(join(ROOT, "deploy", file), join(key, "deploy", file));
}
const nodeHost = pinnedNodeHost(key);
writeFileSync(join(key, "package.json"), '{ "type": "module" }\n');
writeFileSync(
  join(key, "deploy/deploy.ts"),
  'console.log(`ran: ${process.argv.slice(2).join(" ")}`);\n',
);

const asked = (request: string) =>
  spawnSync(join(key, "deploy/ssh-command.sh"), {
    env: { ...nodeHost, SSH_ORIGINAL_COMMAND: request },
    encoding: "utf8",
  }).stdout;

describe("CI's key", () => {
  it("can deploy", () => {
    expect(asked("deploy main")).toBe("ran: --ref main\n");
  });

  it("can reset", () => {
    expect(asked("deploy main reset")).toBe("ran: --ref main --reset\n");
  });

  it.each([
    "",
    "sh",
    "deploy",
    "deploy main; id",
    "deploy $(id)",
    "deploy --reset",
    "deploy main reset more",
    "deploy main wipe",
    "deploy *",
    "deploy ../x",
    "deploy main --env x",
    "deploy main\nid",
  ])("cannot run %j", (request) => {
    expect(asked(request)).toBe("");
  });
});
