/**
 * The Candidates the Conformance Suite checks in the Brokered Composition,
 * one run each (ADR-0029). One of each shape a Brokered App's sign-in takes
 * (ADR-0009). Adding one is a descriptor beside this file and a place below.
 *
 * Each run names the state of the switch that `compose.apps.yaml` gives the
 * application. The composition runs each application in one state only.
 */

import type { CandidateRun } from "../conformance-suite.ts";
import { GEONITY } from "./geonity.ts";
import { LOSTATNIGHT } from "./lostatnight.ts";

export const CANDIDATES: readonly CandidateRun[] = [
  // LostAtNight has no switch yet (issue #468): its own sign-in is open.
  { candidate: LOSTATNIGHT, run: "open" },
  { candidate: GEONITY, run: "closed" },
];
