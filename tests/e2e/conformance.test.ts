import { loadCandidate } from "./candidate.ts";
import { type CandidateRun, conformanceSuite } from "./conformance-suite.ts";
import { switchOfTheRun } from "./switch.ts";

/**
 * The Conformance Suite's crossing, run once per Candidate (ADR-0029).
 *
 * Given `CONFORMANCE_DESCRIPTOR`, the one Candidate that file describes, with
 * its switch in the state `CONFORMANCE_SWITCH` names: how the published
 * runner checks an application outside the composition. Otherwise every
 * Candidate of the Brokered Composition, each in the state the composition
 * runs it in. Each run checks one
 * application against the suite's own client. Together they stand for the
 * direct crossing between the two: one Person gets the same `sub` at every
 * client, which `tests/person-identifier.test.ts` holds.
 */

const descriptor = process.env.CONFORMANCE_DESCRIPTOR;

// Imported only when needed: the composition's Candidates read their
// addresses as they load, and an outside application's run has none to read.
const runs: readonly CandidateRun[] = descriptor
  ? [{ candidate: await loadCandidate(descriptor), run: switchOfTheRun() }]
  : (await import("./candidates/composition.ts")).CANDIDATES;

for (const { candidate, run } of runs) conformanceSuite(candidate, run);
