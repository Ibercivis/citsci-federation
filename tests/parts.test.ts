/**
 * Issue #484's last criterion: a part declared absent appears in the output
 * as absent, and a part neither run nor declared absent fails.
 *
 * What is held is the output itself, so `tests/fixtures/parts-declared.ts` is
 * run in a Vitest of its own and its cases are read back: the name each was
 * registered under, and whether it passed. The end-to-end candidates cannot
 * show the failing shapes, because the type rejects them in `apps.ts`. Needs
 * neither the Broker nor a browser.
 */

import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { createVitest } from "vitest/node";

const FIXTURE = join(import.meta.dirname, "fixtures/parts-declared.ts");

/** Each case the fixture registered, by its full name, and how it ended. */
let outcomes: Record<string, string>;

beforeAll(async () => {
  const exitCode = process.exitCode;
  const vitest = await createVitest(
    {
      config: false,
      root: import.meta.dirname,
      include: [FIXTURE],
      watch: false,
      reporters: [],
    },
    {},
  );
  try {
    const { testModules } = await vitest.start();
    outcomes = {};
    for (const module of testModules) {
      for (const test of module.children.allTests()) {
        outcomes[test.fullName] = test.result().state;
      }
    }
  } finally {
    await vitest.close();
    // The fixture fails on purpose, and a Vitest run sets the exit code of
    // the process it runs in when anything fails. Put back, not zeroed, so a
    // failure from before stays one.
    process.exitCode = exitCode;
  }
});

describe("a part of the Conformance Suite", () => {
  it("runs the checks of a part the descriptor gives", () => {
    expect(outcomes).toMatchObject({ "given > runs the checks": "passed" });
  });

  it("shows a part declared absent as absent, with its reason, and passes", () => {
    expect(outcomes).toMatchObject({
      "absent > is declared absent: the application has no such thing":
        "passed",
    });
  });

  it("fails a part declared absent with no words for a reason", () => {
    expect(outcomes).toMatchObject({
      "absent with a blank reason > is declared absent:    ": "failed",
      "absent with a reason that is not words > is declared absent: true":
        "failed",
    });
  });

  it("fails a part neither given nor declared absent, whatever stands in its place", () => {
    for (const shape of ["undeclared", "null", "false"]) {
      expect(outcomes, shape).toMatchObject({
        [`${shape} > is neither run nor declared absent`]: "failed",
      });
    }
  });

  it("registers one case per shape, and runs no checks for a part it does not have", () => {
    const shapes = Object.keys(outcomes).filter(
      (name) => !name.startsWith("within "),
    );
    expect(shapes).toHaveLength(11);
  });
});

describe("a part that one state of the switch alone can show", () => {
  it("runs its checks in that state", () => {
    expect(outcomes).toMatchObject({
      "given for this state > with the switch open > runs the checks": "passed",
    });
  });

  it("skips its checks in the other state, in a group that names the state they run in", () => {
    expect(outcomes).toMatchObject({
      "given for the other state > with the switch closed > runs the checks":
        "skipped",
    });
  });

  it("is judged in both states: absent passes, undeclared fails", () => {
    expect(outcomes).toMatchObject({
      "absent for the other state > is declared absent: the application has no switch":
        "passed",
      "undeclared for the other state > is neither run nor declared absent":
        "failed",
    });
  });

  it("judges the parts inside it in both states", () => {
    expect(outcomes).toMatchObject({
      "within existing accounts > its own registration > is neither run nor declared absent":
        "failed",
      "within the closed state > its own registration > is neither run nor declared absent":
        "failed",
      "within the closed state > its own providers > is declared absent:  ":
        "failed",
    });
  });
});
