/**
 * The Conformance Suite: what every Brokered App owes the Broker, checked
 * against one candidate. The crossing is defined here, and each other part
 * in a module of its own that `parts.ts` registers.
 *
 * The crossing is what a candidate must hold for a Person to cross between it
 * and any other client of the Broker (ADR-0029).
 *
 * The other party is the suite's own client (`suite-client.ts`), signed in
 * through in the candidate's browser. No second application is involved, so
 * a failure here is the candidate's or the Broker's. That one Person gets the
 * same `sub` at every client is the Broker's property, and the realm's tests
 * hold it: two candidates that each match the suite's client match each
 * other.
 *
 * Parameterised by the candidate's descriptor and nothing else, so the same
 * checks run for every candidate. The rules of `composition.ts` hold. A
 * consent screen is accepted whenever one appears, and "not asked to sign in
 * again" means no password field.
 */

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Browser } from "playwright";
import { PERSON_IDENTIFIER } from "../broker.ts";
import { anonymousUse } from "./anonymous-use.ts";
import {
  asTheCandidate,
  expectARealSignIn,
  sendToTheBroker,
  signInAtTheCandidate,
  signOutAt,
} from "./apps.ts";
import type { BrokeredApp } from "./descriptor.ts";
import { closedState } from "./closed-state.ts";
import { existingAccounts } from "./existing-accounts.ts";
import {
  PERSON,
  brokerAsksForCredentials,
  claim,
  launch,
  requireAnswering,
  visit,
} from "./composition.ts";
import { mobileSplitFlow } from "./mobile-split-flow.ts";
import { part, partWhile } from "./parts.ts";
import {
  asksSilently,
  openTheSuitesClient,
  signInThroughTheSuite,
  signOutThroughTheSuite,
} from "./suite-client.ts";
import type { SwitchState } from "./switch.ts";

/** One run of the suite: a candidate, and the state its switch is in. */
export interface CandidateRun {
  candidate: BrokeredApp;
  run: SwitchState;
}

/** Registers the Conformance Suite for one candidate, whose switch is in
 *  the state given: the crossing, which every candidate has, then each part
 *  its descriptor gives or declares absent. Of the existing-accounts part and
 *  the closed-state part, only the one for that state runs. */
export function conformanceSuite(
  candidate: BrokeredApp,
  run: SwitchState,
): void {
  describe(`${candidate.name}, with the switch ${run}, checked by the Conformance Suite`, () => {
    // One browser for every part: each case opens a context of its own in it
    // (`visit`), so no session crosses from one case to the next.
    let launched: Browser | undefined;
    const browser = (): Browser => {
      if (!launched) {
        throw new Error(
          `No browser for ${candidate.name}: the suite's beforeAll never ` +
            "launched one.",
        );
      }
      return launched;
    };

    beforeAll(async () => {
      await requireAnswering([candidate.base]);
      launched = await launch();
    });

    afterAll(async () => {
      await launched?.close();
    });

    theCrossing(candidate, browser);
    describe("existing accounts", () => {
      partWhile("open", run, candidate.existingAccounts, (present) =>
        existingAccounts(candidate, browser, present),
      );
    });
    describe("the closed state", () => {
      partWhile("closed", run, candidate.closedState, (present) =>
        closedState(candidate, browser, present),
      );
    });
    describe("anonymous use", () => {
      part(candidate.anonymousUse, (present) =>
        anonymousUse(candidate, browser, present),
      );
    });
    describe("the mobile split flow", () => {
      part(candidate.mobile, mobileSplitFlow);
    });
  });
}

/** Registers the crossing: ADR-0029's four checks against the suite's own
 *  client. */
function theCrossing(candidate: BrokeredApp, browser: () => Browser): void {
  const { name } = candidate;

  describe("the crossing", () => {
    let closeTheSuitesClient: (() => Promise<void>) | undefined;

    beforeAll(async () => {
      closeTheSuitesClient = await openTheSuitesClient();
    });

    // Freed with the crossing rather than with the candidate: the next
    // candidate in the file opens the same port.
    afterAll(async () => {
      await closeTheSuitesClient?.();
    });

    it(`lets a Person signed in at ${name} into the suite's client unasked, as the same Person`, async () => {
      const { page, close } = await visit(browser());
      try {
        const shown = await claim(
          `a Person signs in at ${name} through the Broker`,
          async () => {
            expectARealSignIn(
              await signInAtTheCandidate(page, candidate, PERSON),
            );
            return candidate.personIdentifier(page);
          },
        );

        // No Person given: a sign-in form on the way fails right there.
        const suite = await claim(
          `the Person leaves ${name} for the suite's client without signing in again`,
          () => signInThroughTheSuite(page),
        );

        await claim(
          `ADR-0002: ${name} shows the Person Identifier the Broker sends the suite's client`,
          async () => {
            expect(shown, `${name}'s`).toMatch(PERSON_IDENTIFIER);
            expect(suite.sub, "the suite's client's sub").toBe(shown);
          },
        );
      } finally {
        await close();
      }
    });

    it(`lets a Person signed in through the suite's client into ${name} unasked, as the same Person`, async () => {
      const { page, close } = await visit(browser());
      try {
        const suite = await claim(
          "a Person signs in through the suite's client",
          async () => {
            const signIn = await signInThroughTheSuite(page, PERSON);
            expectARealSignIn(signIn.broker);
            return signIn;
          },
        );

        const shown = await claim(
          `the Person arrives at ${name} without signing in again`,
          async () => {
            await signInAtTheCandidate(page, candidate);
            return candidate.personIdentifier(page);
          },
        );

        await claim(
          `ADR-0002: ${name} shows the Person Identifier the Broker sends the suite's client`,
          async () => {
            expect(suite.sub).toMatch(PERSON_IDENTIFIER);
            expect(shown, `${name}'s`).toBe(suite.sub);
          },
        );
      } finally {
        await close();
      }
    });

    it(`ends its own session and the Broker's when the Person signs out at ${name}`, async () => {
      const { page, close } = await visit(browser());
      try {
        await claim(
          `a Person signs in at ${name} through the Broker`,
          async () =>
            expectARealSignIn(
              await signInAtTheCandidate(page, candidate, PERSON),
            ),
        );

        await claim(
          `ADR-0025: signing out at ${name} brings the Person back there, asked nothing`,
          () => signOutAt(page, candidate),
        );

        await claim(
          `ADR-0025: after signing out at ${name}, the suite's client finds no Broker session`,
          async () => {
            expect(await asksSilently(page), "prompt=none").toBe(
              "login_required",
            );
          },
        );

        // The candidate's own session, which no request to the Broker can
        // see: one the sign-out left standing hides the Ibercivis offer, and
        // this fails there.
        await claim(
          `ADR-0025: after signing out at ${name}, the next sign-in there asks for credentials`,
          async () => {
            const asks = await asTheCandidate(page, candidate, async () => {
              await sendToTheBroker(page, candidate);
              return brokerAsksForCredentials(page);
            });
            expect(asks, "the Broker served its sign-in form").toBe(true);
          },
        );
      } finally {
        await close();
      }
    });

    it(`asks for credentials at ${name} once the Person has signed out through the suite's client`, async () => {
      const { page, close } = await visit(browser());
      try {
        // The Person never enters the candidate in this case: an application
        // keeps its own session after a sign-out elsewhere (ADR-0025, half 2
        // not built), and its sign-in page may then send them on unasked.
        const { idToken } = await claim(
          "a Person signs in through the suite's client",
          async () => {
            const signIn = await signInThroughTheSuite(page, PERSON);
            expectARealSignIn(signIn.broker);
            return signIn;
          },
        );

        await claim(
          "ADR-0025: signing out through the suite's client brings the Person back, asked nothing",
          () => signOutThroughTheSuite(page, idToken),
        );

        await claim(
          `ADR-0025: after signing out through the suite's client, the next sign-in at ${name} asks for credentials`,
          async () => {
            const asksForCredentials = await asTheCandidate(
              page,
              candidate,
              async () => {
                await sendToTheBroker(page, candidate);
                return brokerAsksForCredentials(page);
              },
            );
            expect(
              asksForCredentials,
              "the Broker served its sign-in form",
            ).toBe(true);
          },
        );
      } finally {
        await close();
      }
    });
  });
}
