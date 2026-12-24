import type { CandidateRun } from "../conformance-suite.ts";
import { GEONITY } from "./geonity.ts";
import { LOSTATNIGHT } from "./lostatnight.ts";

/** `run` is the state of the switch in `compose.apps.yaml`: closed only where
 *  that file sets `IBERCIVIS_ACCOUNT_ONLY`. */
export const CANDIDATES: readonly CandidateRun[] = [
  { candidate: LOSTATNIGHT, run: "open" },
  { candidate: GEONITY, run: "closed" },
];
