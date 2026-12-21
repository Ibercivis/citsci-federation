/**
 * The state of the switch that a run of the Conformance Suite checks, read
 * from `CONFORMANCE_SWITCH`. Needs neither the Broker nor a browser.
 */

import { expect, it } from "vitest";
import { switchOfTheRun } from "./e2e/switch.ts";

it("is the state CONFORMANCE_SWITCH names", () => {
  expect(switchOfTheRun({ CONFORMANCE_SWITCH: "closed" })).toBe("closed");
  expect(switchOfTheRun({ CONFORMANCE_SWITCH: "open" })).toBe("open");
});

it("is open when CONFORMANCE_SWITCH is unset or blank, as every run was before the closed state", () => {
  expect(switchOfTheRun({})).toBe("open");
  expect(switchOfTheRun({ CONFORMANCE_SWITCH: " " })).toBe("open");
});

it("fails on any other value, naming it, so a misspelt state runs no part", () => {
  expect(() => switchOfTheRun({ CONFORMANCE_SWITCH: "Closed" })).toThrow(
    /"Closed"/,
  );
  expect(() => switchOfTheRun({ CONFORMANCE_SWITCH: "on" })).toThrow(/"on"/);
});
