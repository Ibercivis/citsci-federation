/**
 * The parts of the Conformance Suite a candidate may lack, and how one it
 * lacks is reported (issue #484).
 *
 * A candidate's descriptor names each part: what the suite needs to check it,
 * or the reason the application has no such thing. An absent part is a case
 * of its own in the output, and it passes, so a reader sees the part was
 * considered rather than missed. A part the descriptor neither gives nor
 * declares absent fails: the type rules it out here, but a descriptor written
 * outside this repository is not held by the type.
 */

import { inspect } from "node:util";
import { describe, expect, it } from "vitest";
import type { SwitchState } from "./switch.ts";

/** A part the candidate does not have, and why. */
export interface Absent {
  absent: string;
}

/** What the suite needs to check one part, or the reason the part is absent.
 *  Never both: what the suite needs carries no `absent`. */
export type Part<T extends object> = (T & { readonly absent?: never }) | Absent;

export const absent = (reason: string): Absent => ({ absent: reason });

const isAbsent = <T extends object>(declared: Part<T>): declared is Absent =>
  "absent" in declared;

/** How a reason reads in a case's name, whatever the descriptor put there. */
const shown = (reason: unknown): string =>
  typeof reason === "string" ? reason : inspect(reason);

/** The one case of a part the descriptor neither gives nor declares absent. */
function undeclared(): void {
  it("is neither run nor declared absent", () => {
    expect.fail(
      "The descriptor neither gives this part nor declares it absent.",
    );
  });
}

/** The one case of a part declared absent, which names the reason. It fails
 *  unless the reason is words. Typed as unknown because the descriptor may
 *  not have been held by the type. */
function declaredAbsent(reason: unknown): void {
  it(`is declared absent: ${shown(reason)}`, () => {
    expect(reason, "the reason it is absent").toEqual(
      expect.stringMatching(/\S/),
    );
    // Written out, because the default reporter names no passing case: in CI
    // the absence would otherwise not be in the output at all. Not
    // `console.log`, which that reporter does not show for a passing case.
    process.stdout.write(`${expect.getState().currentTestName}\n`);
  });
}

/**
 * Registers the cases of one part, inside the `describe` that names it: its
 * checks when the descriptor gives the part, one passing case that names the
 * reason when it declares the part absent, and one failing case when it does
 * neither.
 */
export function part<T extends object>(
  declared: Part<T> | undefined,
  checks: (present: T) => void,
): void {
  // Anything but an object is no declaration: `false` or a string would
  // otherwise break `isAbsent` while the suite is being collected.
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

/** Registers cases that only one state of the switch can show, in a group
 *  named for that state. In the other state the whole group is skipped, so a
 *  part registered inside it is not judged: register that part beside it. */
export function casesWhile(
  runsWhile: SwitchState,
  run: SwitchState,
  cases: () => void,
): void {
  describe.skipIf(run !== runsWhile)(`with the switch ${runsWhile}`, () => {
    cases();
  });
}

/** Registers a part that only one state of the switch can show. The
 *  declaration is judged in both states, so a part neither given nor declared
 *  absent fails in each run. */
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
