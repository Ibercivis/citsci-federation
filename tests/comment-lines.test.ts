import { describe, expect, it } from "vitest";
import { classify, syntaxOf } from "../scripts/comment-lines.ts";

function kinds(path: string, text: string): string[] {
  const syntax = syntaxOf(path);
  return syntax === null ? [] : classify(text, syntax).map((line) => line.kind);
}

describe("a value that is commented out", () => {
  it.each([
    [".env.example", "# GOOGLE_CLIENT_ID="],
    ["deploy/env.staging.example", "# IBERCIVIS_ACCOUNT_ONLY=True"],
  ])("is not a comment in %s", (path, line) => {
    expect(kinds(path, `# Why.\n${line}`)).toEqual(["comment", "code"]);
  });

  it("is a comment when it is part of a command", () => {
    expect(kinds(".env", "#   BROKER_MODE=demo pnpm broker:reset")).toEqual([
      "comment",
    ]);
  });

  it("is a comment in a script, where it is code that nobody runs", () => {
    expect(kinds("a.sh", "# RETRIES=3")).toEqual(["comment"]);
  });
});
