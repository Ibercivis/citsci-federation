import { CANDIDATES } from "./apps.ts";
import { conformanceSuite } from "./conformance-suite.ts";

/**
 * The Conformance Suite's crossing, run once per candidate in the Brokered
 * Composition (ADR-0029). Each run checks one application against the
 * suite's own client. Together they stand for the direct crossing between
 * the two: one Person gets the same `sub` at every client, which
 * `tests/person-identifier.test.ts` holds.
 */

for (const candidate of CANDIDATES) conformanceSuite(candidate);
