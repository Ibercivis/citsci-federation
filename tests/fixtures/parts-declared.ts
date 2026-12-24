/**
 * One `describe` per way a descriptor can declare a part, each registered
 * through `part`. Not a test of its own: `tests/parts.test.ts` runs it in a
 * Vitest of its own and reads what was registered and how it ended. The
 * undeclared shapes are cast past the type, as a descriptor written outside
 * this repository would be.
 */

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

// A run with the switch open, and parts that one state alone can show.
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

// The two parts that have parts of their own, each in the state that skips
// its cases, with those parts undeclared or absent for a blank reason.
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
