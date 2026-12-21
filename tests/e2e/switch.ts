/**
 * The state of the Candidate's switch, `IBERCIVIS_ACCOUNT_ONLY`, during one
 * run of the Conformance Suite. An application's CI runs the suite twice,
 * once in each state (ADR-0031). The existing-accounts part runs only with
 * the switch open, and the closed-state part only with it closed.
 *
 * The suite cannot read the switch: the application's CI sets it, starts the
 * application, and says which state it set.
 */

/** Open is the state before the Cutover, closed the state after it
 *  (ADR-0027). */
export type SwitchState = "open" | "closed";

const STATES: readonly SwitchState[] = ["open", "closed"];

const isState = (value: string): value is SwitchState =>
  (STATES as readonly string[]).includes(value);

/** The state that `CONFORMANCE_SWITCH` names. Left unset, open: the state
 *  that every application ran the suite in before the closed-state part
 *  existed. Any other value fails, so a misspelt state never runs the wrong
 *  part. */
export function switchOfTheRun(
  env: Readonly<Record<string, string | undefined>> = process.env,
): SwitchState {
  const value = env.CONFORMANCE_SWITCH?.trim() || "open";
  if (!isState(value)) {
    throw new Error(
      `CONFORMANCE_SWITCH is ${JSON.stringify(value)}: give "open" or ` +
        '"closed", the state of the application\'s IBERCIVIS_ACCOUNT_ONLY.',
    );
  }
  return value;
}
