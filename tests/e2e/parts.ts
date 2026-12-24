/**
 * What a part is, and how the suite reports an absent one:
 * `docs/specs/spec-shared-identification.md`, "The rest of the Conformance
 * Suite is parts". No type checks a descriptor written outside this
 * repository, so the functions here handle any value in place of a part.
 */

import { inspect } from "node:util";
import { describe, expect, it } from "vitest";
import type { SwitchState } from "./switch.ts";

export interface Absent {
  absent: string;
}

export type Part<T extends object> = (T & { readonly absent?: never }) | Absent;

export const absent = (reason: string): Absent => ({ absent: reason });

const isAbsent = <T extends object>(declared: Part<T>): declared is Absent =>
  "absent" in declared;

const shown = (reason: unknown): string =>
  typeof reason === "string" ? reason : inspect(reason);

function undeclared(): void {
  it("is neither run nor declared absent", () => {
    expect.fail(
      "The descriptor neither gives this part nor declares it absent.",
    );
  });
}

function declaredAbsent(reason: unknown): void {
  it(`is declared absent: ${shown(reason)}`, () => {
    expect(reason, "the reason it is absent").toEqual(
      expect.stringMatching(/\S/),
    );
    // The default reporter does not name this case when the whole run passes.
    process.stdout.write(`${expect.getState().currentTestName}\n`);
  });
}

export function part<T extends object>(
  declared: Part<T> | undefined,
  checks: (present: T) => void,
): void {
  // `isAbsent` throws on a value that is not an object, and that would stop the
  // collection of the suite.
  if (typeof declared !== "object" || declared === null) {
    undeclared();
    return;
  }
  if (isAbsent(declared)) {
    declaredAbsent(declared.absent);
    return;
  }
  checks(declared);
}

/** Never register a part inside `cases`: in the other state of the switch, a
 *  missing part would be skipped and not reported. `partWhile` reports it. */
export function casesWhile(
  runsWhile: SwitchState,
  run: SwitchState,
  cases: () => void,
): void {
  describe.skipIf(run !== runsWhile)(`with the switch ${runsWhile}`, () => {
    cases();
  });
}

export function partWhile<T extends object>(
  runsWhile: SwitchState,
  run: SwitchState,
  declared: Part<T> | undefined,
  checks: (present: T) => void,
): void {
  part(declared, (present) => {
    casesWhile(runsWhile, run, () => checks(present));
  });
}
