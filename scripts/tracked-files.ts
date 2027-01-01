import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

/** The text of each file that `git ls-files` lists with these arguments, by path. */
export function trackedFiles(...args: string[]): Map<string, string> {
  const listed = execFileSync("git", ["ls-files", "-z", ...args], {
    encoding: "utf8",
  });
  const texts = new Map<string, string>();
  for (const path of listed.split("\0").filter(Boolean)) {
    try {
      texts.set(path, readFileSync(path, "utf8"));
    } catch {
      continue; // listed by git, deleted in the working tree
    }
  }
  return texts;
}
