/**
 * The root certificate of the proxy's local certificate authority, which Caddy
 * makes on the proxy's first start. A worktree uses the main checkout's
 * (README.md, "From a git worktree").
 *
 * Trusted by adding it, never by turning verification off: a case against a
 * Broker whose certificate nobody checked proves nothing a Brokered App can
 * rely on.
 */

import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";

const ROOT = join(import.meta.dirname, "..");
const CA = "proxy/data/ca/root.crt";

/** This checkout when git cannot say: then the run reports the missing
 *  file. */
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
