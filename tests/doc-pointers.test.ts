import { describe, expect, it } from "vitest";
import { brokenPointers } from "../scripts/doc-pointers.ts";

const ADR_4 = "docs/adr/0004-identities-join.md";
const ADR_9 = "docs/adr/0009-the-composition.md";
const NOTE = "docs/notes/2026-12-21-maven-retries.md";

function check(extra: Record<string, string>): string[] {
  const files = new Map(
    Object.entries({
      [ADR_4]:
        "# Identities join\n\nWhat enforces the **negative** direction is a rule.\n",
      [ADR_9]: "# The composition\n\nOne paragraph.\n",
      [NOTE]: "# Maven retries\n\nThe prefix changed.\n",
      ...extra,
    }),
  );
  return brokenPointers({ files });
}

describe("a pointer that leads to its text", () => {
  it("passes for an ADR, a quoted phrase and a note", () => {
    expect(
      check({
        "tests/a.test.ts": [
          '// ADR-0004, "What enforces the negative',
          '// direction". See docs/notes/2026-12-21-maven-retries.md, "The prefix".',
          "it('x', () => {});",
        ].join("\n"),
      }),
    ).toEqual([]);
  });
});

describe("a pointer that leads to no text", () => {
  it("fails when the ADR number has no file", () => {
    expect(
      check({ "broker/Dockerfile": "# ADR-0099 says why.\nFROM x\n" }),
    ).toEqual(["broker/Dockerfile:1: ADR-0099 is not in docs/adr/"]);
  });

  it("fails when the ADR is retired, and gives the line it left", () => {
    expect(
      check({
        [ADR_9]: "# The composition\n\nSuperseded by ADR-0004.\n",
        "README.md": "# Readme\n\nThe composition is in ADR-0009.\n",
      }),
    ).toEqual(['README.md:3: ADR-0009 is retired: "Superseded by ADR-0004."']);
  });

  it("fails when the quoted phrase is not in the ADR", () => {
    expect(
      check({
        "a.ts": '/** ADR-0004, "Nothing in the flow is a closed door". */\n',
      }),
    ).toEqual([
      'a.ts:1: ADR-0004 does not contain "Nothing in the flow is a closed door"',
    ]);
  });

  it("fails when the quoted phrase is not in the Markdown file", () => {
    expect(
      check({
        "a.sh":
          '# See `docs/notes/2026-12-21-maven-retries.md`, "The suffix".\ntrue\n',
      }),
    ).toEqual([
      'a.sh:1: docs/notes/2026-12-21-maven-retries.md does not contain "The suffix"',
    ]);
  });

  it("reads a Markdown name with no directory", () => {
    expect(
      check({
        "CODING_STANDARDS.md": "# Standards\n\n## Comments\n",
        "a.ts": '// CODING_STANDARDS.md, "Remarks".\n',
      }),
    ).toEqual(['a.ts:1: CODING_STANDARDS.md does not contain "Remarks"']);
  });

  it("fails when a Markdown passage quotes a file that does not exist", () => {
    expect(
      check({
        "docs/agents/a.md":
          'See docs/notes/2026-01-01-gone.md, "The prefix".\n',
      }),
    ).toEqual([
      "docs/agents/a.md:1: docs/notes/2026-01-01-gone.md does not exist",
    ]);
  });

  it("fails when a comment names a Markdown file that does not exist", () => {
    expect(
      check({ "a.sh": "# See docs/notes/2026-01-01-gone.md.\ntrue\n" }),
    ).toEqual(["a.sh:1: docs/notes/2026-01-01-gone.md does not exist"]);
  });
});

describe("the comments of each kind of file", () => {
  const GONE = "docs/notes/2026-01-01-gone.md";

  // The value under each comment names the same missing file. It is not a
  // comment, so only the comment is reported.
  it.each([
    ["a.ts", `// See\n// ${GONE}.\nconst a = "${GONE}";\n`],
    ["a.css", `/* See\n   ${GONE}. */\na { content: "${GONE}"; }\n`],
    [
      ".vscode/extensions.json",
      `// See\n// ${GONE}.\n{ "recommendations": ["${GONE}"] }\n`,
    ],
    ["a.sh", `# See\n# ${GONE}.\na=${GONE}\n`],
    [".gitignore", `# See\n# ${GONE}.\n${GONE}\n`],
    ["broker/.dockerignore", `# See\n# ${GONE}.\n!${GONE}\n`],
    ["a.Dockerfile.dockerignore", `# See\n# ${GONE}.\n!${GONE}\n`],
    ["deploy/apache.conf.example", `# See\n# ${GONE}.\nInclude ${GONE}\n`],
    [".env", `# See\n# ${GONE}.\nA=${GONE}\n`],
    [".env.example", `# See\n# ${GONE}.\n# A=${GONE}\n`],
    ["deploy/env.staging.example", `# See\n# ${GONE}.\n# A=${GONE}\n`],
    ["broker/pom.xml", `<!--\n  See ${GONE}.\n-->\n<a>${GONE}</a>\n`],
    ["a.ftl", `<#--\n  See ${GONE}.\n-->\n<p>${GONE}</p>\n`],
  ])("fails in %s when the comment names a missing file", (path, text) => {
    expect(check({ [path]: text })).toEqual([
      expect.stringMatching(/^\S+:1: \S+gone\.md does not exist$/),
    ]);
  });

  it.each([
    ["broker/pom.xml", '<!-- ADR-0004, "No such words". -->\n<a/>\n'],
    ["a.ftl", '<#-- ADR-0004, "No such words". -->\n<p></p>\n'],
  ])("reads a block on one line in %s", (path, text) => {
    expect(check({ [path]: text })).toEqual([
      `${path}:1: ADR-0004 does not contain "No such words"`,
    ]);
  });
});

describe("an ADR number in a string", () => {
  const retired = {
    [ADR_9]: "# The composition\n\nSuperseded by ADR-0004.\n",
  };

  it("passes when the ADR is there, with no look at the words after it", () => {
    expect(
      check({ "a.test.ts": `it('ADR-0004, "No such words"', () => {});\n` }),
    ).toEqual([]);
  });

  it.each([
    ["a.test.ts", 'const a = 1;\nexpect(a, "one (ADR-0009)").toBe(1);\n'],
    [
      "a.test.ts",
      "// The title.\nit(`ADR-0009: ${name} signs in`, () => {});\n",
    ],
    ["broker/A.java", 'x();\n    + " the bare UUID ADR-0009 rejects.");\n'],
    [
      "broker/realm/base.json",
      '{\n  "description": "Outside (ADR-0009)."\n}\n',
    ],
    ["a.sh", 'set -e\necho "ADR-0009 says why"\n'],
  ])("fails in %s when the ADR is retired", (path, text) => {
    expect(check({ ...retired, [path]: text })).toEqual([
      `${path}:2: ADR-0009 is retired: "Superseded by ADR-0004."`,
    ]);
  });

  it("fails when the ADR number has no file, except the one these cases invent", () => {
    const text = 'const a = "ADR-0099";\n';

    expect(check({ "tests/a.test.ts": text })).toEqual([
      "tests/a.test.ts:1: ADR-0099 is not in docs/adr/",
    ]);
    expect(check({ "tests/doc-pointers.test.ts": text })).toEqual([]);
  });
});

describe("text that is not a pointer", () => {
  it("leaves a retired ADR's own line, and the notes, alone", () => {
    expect(
      check({
        [ADR_9]: "# The composition\n\nSuperseded by ADR-0004.\n",
        "docs/notes/2026-11-01-old.md":
          "ADR-0009 and ADR-0099 were true then.\n",
      }),
    ).toEqual([]);
  });

  it("skips a path in a string, and a path inside a command", () => {
    expect(
      check({
        "a.sh": [
          'body="see docs/notes/x.md"',
          "# in `cat > docs/notes/x.md` a redirection stands first",
        ].join("\n"),
      }),
    ).toEqual([]);
  });

  it("leaves a Markdown name with no directory alone when no such file is here", () => {
    expect(check({ "a.sh": "# Its LOCAL-DEV.md says how.\ntrue\n" })).toEqual(
      [],
    );
  });
});
