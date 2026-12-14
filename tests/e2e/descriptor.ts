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
import type { ClosedRegistration } from "./closed-registration.ts";
import type { ExistingAccount } from "./existing-accounts.ts";
import type { MobileSplitFlow } from "./mobile-split-flow.ts";
import type { Part } from "./parts.ts";

export { configured } from "../broker.ts";
export { navigating, setting } from "./composition.ts";
export { type Absent, type Part, absent } from "./parts.ts";
export type {
  AnonymousUse,
  ClosedRegistration,
  ExistingAccount,
  MobileSplitFlow,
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
  /** Registration, closed now that the Broker makes accounts (ADR-0007). */
  registration: Part<ClosedRegistration>;
  /** An account that signs in the way it did before the Broker, with an
   *  address and a password at the application's own form (ADR-0007). */
  existingAccounts: Part<ExistingAccount>;
  /** Using the application without an account (ADR-0006). */
  anonymousUse: Part<AnonymousUse>;
  /** Its mobile app, signing in in the split flow (ADR-0022). */
  mobile: Part<MobileSplitFlow>;
  /** Back from the Broker: finishes whatever the application asks of a
   *  Person on arrival that is not a sign-in, and returns once they are in. */
  arrive(page: Page): Promise<void>;
  /** The Person Identifier, read where the application shows it to the
   *  Person it belongs to. */
  personIdentifier(page: Page): Promise<string>;
  /** Does what a signed-in Person does to sign out, up to and including the
   *  last press. `signOutAt` in `apps.ts` waits for what follows. */
  pressSignOut(page: Page): Promise<void>;
}
