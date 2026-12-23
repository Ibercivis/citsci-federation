/**
 * The Candidates the Conformance Suite checks in the Brokered Composition,
 * one run each (ADR-0029). One of each shape a Brokered App's sign-in takes
 * (ADR-0009). Adding one is a descriptor beside this file and a place below.
 */

import type { BrokeredApp } from "#conformance-suite";
import { GEONITY } from "./geonity.ts";
import { LOSTATNIGHT } from "./lostatnight.ts";

export const CANDIDATES: readonly BrokeredApp[] = [LOSTATNIGHT, GEONITY];
