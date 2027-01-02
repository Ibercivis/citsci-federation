import type { CandidateRun } from "../conformance-suite.ts";
import { GEONITY } from "./geonity.ts";
import { LOSTATNIGHT } from "./lostatnight.ts";

/** `run`: closed only where `compose.apps.yaml` sets `IBERCIVIS_ACCOUNT_ONLY`. */
export const CANDIDATES: readonly CandidateRun[] = [
  { candidate: LOSTATNIGHT, run: "open" },
  { candidate: GEONITY, run: "closed" },
];
