/** The proxy's certificate authority, which the tests add to the ones Node
 *  trusts: README.md, "Never turn verification off". A worktree uses the one of
 *  the main checkout: README.md, "From a git worktree". */

import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";

const ROOT = join(import.meta.dirname, "..");
const CA = "proxy/data/ca/root.crt";

/** Without git, this checkout: the run then reports the missing file. */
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
