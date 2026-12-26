import { loadCandidate } from "./candidate.ts";
import { checkCandidateRedirectUri } from "./candidate-redirect.ts";
import { type CandidateRun, conformanceSuite } from "./conformance-suite.ts";
import { switchOfTheRun } from "./switch.ts";

const descriptor = process.env.CONFORMANCE_DESCRIPTOR;

checkCandidateRedirectUri();

// Imported only when needed: the descriptors of the composition read their
// addresses as they load, and the run of an outside application has none.
const runs: readonly CandidateRun[] = descriptor
  ? [{ candidate: await loadCandidate(descriptor), run: switchOfTheRun() }]
  : (await import("./candidates/composition.ts")).CANDIDATES;

for (const { candidate, run } of runs) conformanceSuite(candidate, run);
