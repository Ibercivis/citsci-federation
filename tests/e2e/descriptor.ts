/**
 * What a Candidate's descriptor may import, and the shape it exports.
 *
 * A descriptor is one module whose default export is a `BrokeredApp`. The
 * composition's candidates are descriptors of this kind (`candidates/`), and
 * an application outside it writes one in its own repository and hands it to
 * the published runner, which mounts it inside the suite. There it imports
 * this module as `#conformance-suite`, the name `package.json` maps here, and
 * nothing else of the suite's: whatever this module does not export is free
 * to change between releases.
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
  /** The name a Person knows it by. */
  name: string;
  /** The address of its web front end. */
  base: string;
  /** Where a Person signs in. */
  signInPath: string;
  /** What a Person presses on the sign-in page, or at the old registration
   *  address, to go on with an Ibercivis account. */
  ibercivisOffer(page: Page): Locator;
  /** The page where a signed-in Person sees their own account. */
  profilePath: string;
  /** With the switch open: an account that signs in at the application's own
   *  form, with an address and a password, and the registration still offered,
   *  until the Cutover (ADR-0027). */
  existingAccounts: Part<ExistingAccounts>;
  /** With the switch closed: every way in of the application's own refused,
   *  and the account from before the Broker reached through it (ADR-0027). */
  closedState: Part<ClosedState>;
  /** Using the application without an account. */
  anonymousUse: Part<AnonymousUse>;
  /** Its mobile app, signing in in the split flow (ADR-0022). */
  mobile: Part<MobileSplitFlow>;
  /** Back from the Broker: finishes whatever the application asks of a
   *  Person on arrival that is not a sign-in, and returns once they are in.
   *  With the switch closed, that includes accepting the offer to link an
   *  account from before the Broker (ADR-0027). */
  arrive(page: Page): Promise<void>;
  /** The Person Identifier, read where the application shows it to the
   *  Person it belongs to. */
  personIdentifier(page: Page): Promise<string>;
  /** Does what a signed-in Person does to sign out, up to and including the
   *  last press. `signOutAt` in `apps.ts` waits for what follows. */
  pressSignOut(page: Page): Promise<void>;
}
