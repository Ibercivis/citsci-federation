import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseEnv } from "node:util";
import { readTexts } from "../broker/realm/texts.ts";
import { SUPPLIED_AT_RUN } from "../conformance/render.ts";
import { declaredCredentials, referencedNames } from "./realm.ts";

/** Seam 2: no credential worth protecting is committed. The rule:
 *  `broker/README.md`, "Development credentials in the file". */

const ROOT = new URL("../", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, ROOT), "utf8");
const git = (...args: string[]) =>
  execFileSync("git", args, { cwd: ROOT, encoding: "utf8" });

const referenced = new Set(
  [
    read("broker/realm/base.json"),
    read("broker/realm/testing.json"),
    JSON.stringify(readTexts()),
  ].flatMap(referencedNames),
);

const constants = new Set(Object.keys(parseEnv(read(".env"))));

/** Commented out there: `docs/broker/identity-sources.md`, "The default applies
 *  only to a name that is unset". */
const exampleText = read(".env.example");
const example = Object.fromEntries(
  [...exampleText.matchAll(/^#[ \t]*([A-Z_][A-Z0-9_]*)=(.*)$/gm)].map(
    ([, name = "", value = ""]) => [name, value.trim()],
  ),
);

/** A candidate sets these when it runs the suite, as `render.ts` says, and
 *  only a testing Broker reads them. */
const secrets = [...referenced].filter(
  (name) => !constants.has(name) && !name.startsWith(SUPPLIED_AT_RUN),
);

describe("the secrets the realm references", () => {
  it("are each named in .env.example", () => {
    expect(Object.keys(example).toSorted()).toEqual(secrets.toSorted());
  });

  it("carry no value in .env.example", () => {
    const valued = Object.entries(example).filter(([, value]) => value !== "");

    expect(valued).toEqual([]);
  });

  it("are set by nothing in .env.example that a copy would keep", () => {
    expect(
      Object.keys(parseEnv(exampleText)),
      "Uncommented, even empty, a name copied into .env.local is set, and the source's button fails at the Broker.",
    ).toEqual([]);
  });

  it("are valued in a file git ignores", () => {
    // `--no-index` asks the ignore rules alone. Without it, a tracked file reads
    // as not ignored.
    expect(() =>
      git("check-ignore", "--quiet", "--no-index", ".env.local"),
    ).not.toThrow();
  });

  it("are valued in no tracked file", () => {
    const tracked = git("ls-files", "-z").split("\0").filter(Boolean);
    const valuedIn = tracked.filter((path) => {
      let text: string;
      try {
        text = read(path);
      } catch {
        return false;
      }
      // `NAME=value` in a shell or env file, `NAME: value` or `- NAME=value` in
      // YAML. A value that is itself a `${…}` is for the next case.
      return secrets.some((name) =>
        new RegExp(
          `^[ \\t]*(?:export[ \\t]+|-[ \\t]+)?(["']?)${name}\\1[ \\t]*[:=][ \\t]*(?!["']?\\$\\{)\\S`,
          "m",
        ).test(text),
      );
    });

    expect(valuedIn).toEqual([]);
  });

  it("are defaulted to nothing but not-configured, in every tracked file", () => {
    // A default is a value in the file too: `${NAME:key}` in the realm,
    // `${NAME:-key}` in compose. Why `not-configured` is the exception:
    // `docs/broker/identity-sources.md`, "Their credentials are".
    const tracked = git("ls-files", "-z").split("\0").filter(Boolean);
    const defaulted = tracked.flatMap((path) => {
      let text: string;
      try {
        text = read(path);
      } catch {
        return [];
      }
      return (
        [...text.matchAll(/\$\{([A-Z_][A-Z0-9_]*):([^}]*)\}/g)]
          .filter(([, name = ""]) => secrets.includes(name))
          // `${NAME:?message}` is compose refusing to start, and holds no value.
          .filter(([, , after = ""]) => {
            const fallback = after.replace(/^-/, "");

            return !fallback.startsWith("?") && fallback !== "not-configured";
          })
          .map(([match = "", name = ""]) => `${path}: ${name} in ${match}`)
      );
    });

    expect(defaulted).toEqual([]);
  });

  it("are what the realm names where a launch source's credentials go", () => {
    // Somebody pastes the real key here to see the button work. The name is
    // then gone, and the cases above look for a name that no file mentions.
    const reference = /^\$\{([A-Z_][A-Z0-9_]*):not-configured\}$/;
    const declared = ["google", "github"].flatMap((alias) =>
      Object.entries(declaredCredentials(alias)).map(
        ([field, value]) => [`${alias}.${field}`, value] as const,
      ),
    );

    expect(
      declared.filter(
        ([, value]) => !secrets.includes(reference.exec(value)?.[1] ?? ""),
      ),
    ).toEqual([]);
  });
});
