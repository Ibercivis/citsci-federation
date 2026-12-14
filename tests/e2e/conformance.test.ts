import type { BrokeredApp } from "./descriptor.ts";
import { loadCandidate } from "./candidate.ts";
import { conformanceSuite } from "./conformance-suite.ts";

/**
 * The Conformance Suite's crossing, run once per Candidate (ADR-0029).
 *
 * Given `CONFORMANCE_DESCRIPTOR`, the one Candidate that file describes: how
 * the published runner checks an application outside the composition.
 * Otherwise every Candidate of the Brokered Composition. Each run checks one
 * application against the suite's own client. Together they stand for the
 * direct crossing between the two: one Person gets the same `sub` at every
 * client, which `tests/person-identifier.test.ts` holds.
 */

const descriptor = process.env.CONFORMANCE_DESCRIPTOR;

// Imported only when needed: the composition's Candidates read their
// addresses as they load, and an outside application's run has none to read.
const candidates: readonly BrokeredApp[] = descriptor
  ? [await loadCandidate(descriptor)]
  : (await import("./candidates/composition.ts")).CANDIDATES;

for (const candidate of candidates) conformanceSuite(candidate);
