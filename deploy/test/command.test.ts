import { describe, expect, it } from "vitest";
import { cmd } from "../command.ts";

describe("cmd", () => {
  it("splits the literal text on whitespace", () => {
    expect(cmd`git  fetch\n --quiet`).toEqual(["git", "fetch", "--quiet"]);
  });

  it("keeps an interpolated string as one argument, spaces and all", () => {
    const script = "import sys; print(sys.argv)";
    expect(cmd`python -c ${script} x`).toEqual(["python", "-c", script, "x"]);
  });

  it("joins an interpolated string to the text it touches", () => {
    const folder = "my app";
    expect(cmd`git -C apps/${folder}/x rev-parse ${"main"}^{commit}`).toEqual([
      "git",
      "-C",
      "apps/my app/x",
      "rev-parse",
      "main^{commit}",
    ]);
  });

  it("keeps an empty string as an empty argument", () => {
    expect(cmd`printf ${""}`).toEqual(["printf", ""]);
  });

  it("gives each item of a list its own argument", () => {
    const args = ["compose", "-f", "a b.yaml"];
    expect(cmd`docker ${args} up ${[]} ${["x", "y"]}`).toEqual([
      "docker",
      "compose",
      "-f",
      "a b.yaml",
      "up",
      "x",
      "y",
    ]);
  });

  it("refuses a list glued to text", () => {
    expect(() => cmd`up --${["a"]}`).toThrow(/glued/);
    expect(() => cmd`up ${["a"]}=b`).toThrow(/glued/);
  });
});
