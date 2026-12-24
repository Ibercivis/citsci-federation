/** The state of the Candidate's `IBERCIVIS_ACCOUNT_ONLY`: open before the
 *  Cutover, closed after it (ADR-0027). */
export type SwitchState = "open" | "closed";

const STATES: readonly SwitchState[] = ["open", "closed"];

const isState = (value: string): value is SwitchState =>
  (STATES as readonly string[]).includes(value);

/** The suite cannot read the switch. The application's CI sets it, and gives
 *  the same state here. */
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
