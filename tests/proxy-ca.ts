/**
 * The root certificate of the proxy's local certificate authority, which
 * signs the certificate the Broker is served over HTTPS with.
 *
 * Caddy makes it the first time the proxy starts, in `proxy/data/`, and keeps
 * it there across restarts; the `proxy-ca` service copies it to where anyone
 * can read it (compose.yaml). Each machine has its own: nothing here is
 * shared, and a run on a machine that has never started the proxy finds no
 * file and fails to verify the Broker, which is the right failure. A git
 * worktree uses the main checkout's ("From a git worktree" in README.md).
 *
 * Trusted by adding it, never by turning verification off: a case that
 * passed against a Broker whose certificate nobody checked would prove
 * nothing a Brokered App could rely on.
 */

import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";

const ROOT = join(import.meta.dirname, "..");
const CA = "proxy/data/ca/root.crt";

/** The main checkout of this repository, or this checkout when git cannot
 *  say: then the missing file is what the run reports. */
function mainCheckout(): string {
  try {
    const commonDir = execFileSync(
      "git",
      ["rev-parse", "--path-format=absolute", "--git-common-dir"],
      { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
    ).trim();
    return dirname(commonDir);
  } catch {
    return ROOT;
  }
}

export const PROXY_CA = existsSync(join(ROOT, CA))
  ? join(ROOT, CA)
  : join(mainCheckout(), CA);
