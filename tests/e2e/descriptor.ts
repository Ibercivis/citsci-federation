/**
 * What a Candidate's descriptor may import, and the shape of its default
 * export. An application outside the composition writes its descriptor in its
 * own repository, and the published runner mounts it inside the suite. There it
 * imports this module as `#conformance-suite`, and nothing else of the suite:
 * whatever this module does not export can change in any release.
 */

import type { Locator, Page } from "playwright";
import type { AnonymousUse } from "./anonymous-use.ts";
import type {
  ClosedRegistration,
  ClosedState,
  Trying,
  WayIn,
} from "./closed-state.ts";
import type {
  ExistingAccount,
  ExistingAccounts,
  Registration,
} from "./existing-accounts.ts";
import type { MobileSplitFlow } from "./mobile-split-flow.ts";
import type { Part } from "./parts.ts";

export { configured } from "../broker.ts";
export { navigating, setting } from "./composition.ts";
export { type Absent, type Part, absent } from "./parts.ts";
export type {
  AnonymousUse,
  ClosedRegistration,
  ClosedState,
  ExistingAccount,
  ExistingAccounts,
  MobileSplitFlow,
  Registration,
  Trying,
  WayIn,
};

export interface BrokeredApp {
  name: string;
  /** The address of its web front end. */
  base: string;
  signInPath: string;
  /** What a Person presses to go on with an Ibercivis account, on the sign-in
   *  page and at the old registration address. */
  ibercivisOffer(page: Page): Locator;
  /** The page where a signed-in Person sees their own account. */
  profilePath: string;
  /** Checked with the switch open, the state before the Cutover (ADR-0027). */
  existingAccounts: Part<ExistingAccounts>;
  /** Checked with the switch closed, the state after it. */
  closedState: Part<ClosedState>;
  anonymousUse: Part<AnonymousUse>;
  /** The sign-in of its mobile app (ADR-0022). */
  mobile: Part<MobileSplitFlow>;
  /** Back from the Broker: answers whatever the application asks that is not a
   *  sign-in, and returns once the Person is in. With the switch closed, that
   *  includes accepting the offer to link an account from before the Broker
   *  (ADR-0027), and the terms shown before a new account is made. */
  arrive(page: Page): Promise<void>;
  /** The Person Identifier, read where the application shows it to the Person. */
  personIdentifier(page: Page): Promise<string>;
  /** Returns after the last press: the suite waits for what follows. */
  pressSignOut(page: Page): Promise<void>;
}
