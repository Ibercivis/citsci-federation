/** Not a test file: `tests/parts.test.ts` runs it. A cast is a shape that only a
 *  descriptor written outside this repository can have (`tests/e2e/parts.ts`). */

import { describe, expect, it } from "vitest";
import { closedState } from "../e2e/closed-state.ts";
import type { BrokeredApp } from "../e2e/descriptor.ts";
import { existingAccounts } from "../e2e/existing-accounts.ts";
import { type Part, absent, part, partWhile } from "../e2e/parts.ts";

interface Thing {
  name: string;
}

function checks(present: Thing): void {
  it("runs the checks", () => {
    expect(present.name).toBe("a thing");
  });
}

const DECLARATIONS: Record<string, Part<Thing> | undefined> = {
  given: { name: "a thing" },
  absent: absent("the application has no such thing"),
  "absent with a blank reason": absent("   "),
  "absent with a reason that is not words": { absent: true } as never,
  undeclared: undefined,
  null: null as never,
  false: false as never,
};

describe.each(Object.entries(DECLARATIONS))("%s", (_, declared) => {
  part(declared, checks);
});

const WHILE_CLOSED: Record<string, Part<Thing> | undefined> = {
  "given for the other state": { name: "a thing" },
  "absent for the other state": absent("the application has no switch"),
  "undeclared for the other state": undefined,
};

describe.each(Object.entries(WHILE_CLOSED))("%s", (_, declared) => {
  partWhile("closed", "open", declared, checks);
});

describe("given for this state", () => {
  partWhile("open", "open", { name: "a thing" }, checks);
});

// Each of these two parts has parts of its own. The run is in the state that
// skips its cases, and the parts inside it must be judged all the same.
const CANDIDATE = { name: "an application" } as BrokeredApp;
const noBrowser = (): never => {
  throw new Error("A skipped case asked for a browser.");
};

describe("within existing accounts", () => {
  existingAccounts(CANDIDATE, noBrowser, "closed", {} as never);
});

describe("within the closed state", () => {
  closedState(CANDIDATE, noBrowser, "open", {
    ownProviders: absent(" "),
  } as never);
});
