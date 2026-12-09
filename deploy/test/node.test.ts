// deploy/node.sh, the Node that deploy.ts runs on. Without the real archive a
// test can show two things: an installed Node is used as it is, and a download
// that does not match the pin is never unpacked. The host shows the rest.
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readdirSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { pinnedNodeHost, ROOT, scratch } from "./fixtures.ts";

const pinnedNode = (env: NodeJS.ProcessEnv, args: readonly string[] = []) =>
  spawnSync("sh", [join(ROOT, "deploy/node.sh"), ...args], {
    env,
    encoding: "utf8",
  });

/** A command that only writes down that it ran. */
function stub(bin: string, name: string, body: string) {
  mkdirSync(bin, { recursive: true });
  writeFileSync(join(bin, name), `#!/bin/sh\n${body}\n`);
  chmodSync(join(bin, name), 0o755);
}

describe("the pinned Node", () => {
  it("is used as it is when installed", () => {
    const { status, stdout } = pinnedNode(pinnedNodeHost(scratch()));
    expect(status).toBe(0);
    expect(realpathSync(stdout.trim())).toBe(realpathSync(process.execPath));
  });

  it("is never unpacked from a download that does not match the pin", () => {
    const dir = scratch();
    const host = pinnedNodeHost(dir);
    rmSync(host.XDG_DATA_HOME, { recursive: true });
    const bin = join(dir, "bin");
    stub(
      bin,
      "curl",
      'while [ "$#" -gt 0 ]; do [ "$1" = -o ] && out=$2; shift; done\necho "not node" >"$out"',
    );
    stub(bin, "tar", `: >${join(dir, "tar-ran")}`);

    const { status, stdout, stderr } = pinnedNode({
      ...host,
      PATH: `${bin}:${host.PATH}`,
    });
    expect(status).not.toBe(0);
    expect(stdout).toBe("");
    expect(stderr).toContain("does not match its pinned checksum");
    expect(existsSync(join(dir, "tar-ran"))).toBe(false);
    expect(readdirSync(join(host.XDG_DATA_HOME, "citsci-deploy"))).toEqual([]);
  });

  it("is passed over for a Node 24 or newer on the PATH, on a laptop", () => {
    const dir = scratch();
    const host = pinnedNodeHost(dir);
    rmSync(host.XDG_DATA_HOME, { recursive: true });
    const bin = join(dir, "bin");
    mkdirSync(bin);
    symlinkSync(process.execPath, join(bin, "node"));
    const { status, stdout } = pinnedNode(
      { ...host, PATH: `${bin}:${host.PATH}` },
      ["--any"],
    );
    expect(status).toBe(0);
    expect(stdout.trim()).toBe(join(bin, "node"));
  });

  it("is used on a laptop whose Node is older than 24", () => {
    const dir = scratch();
    const host = pinnedNodeHost(dir);
    const bin = join(dir, "bin");
    stub(bin, "node", "exit 1");
    const { status, stdout } = pinnedNode(
      { ...host, PATH: `${bin}:${host.PATH}` },
      ["--any"],
    );
    expect(status).toBe(0);
    expect(realpathSync(stdout.trim())).toBe(realpathSync(process.execPath));
  });

  it("is refused on a platform with no pin", () => {
    const dir = scratch();
    const host = pinnedNodeHost(dir);
    const bin = join(dir, "bin");
    stub(bin, "uname", "echo FreeBSD amd64");
    const { status, stderr } = pinnedNode({
      ...host,
      PATH: `${bin}:${host.PATH}`,
    });
    expect(status).not.toBe(0);
    expect(stderr).toContain("no Node is pinned for FreeBSD amd64");
  });
});
