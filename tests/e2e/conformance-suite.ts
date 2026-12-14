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
 * checks run for every candidate. ADR-0020's rules hold throughout: a fresh
 * browser per case, a consent screen accepted whenever one appears, and "not
 * asked to sign in again" read as no password field.
 */

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Browser, Page } from "playwright";
import { PERSON_IDENTIFIER } from "../broker.ts";
import { anonymousUse } from "./anonymous-use.ts";
import { sendToTheBroker, signOutAt } from "./apps.ts";
import type { BrokeredApp } from "./descriptor.ts";
import { closedRegistration } from "./closed-registration.ts";
import { existingAccounts } from "./existing-accounts.ts";
import {
  type BrokerVisit,
  PERSON,
  type Person,
  brokerAsksForCredentials,
  claim,
  launch,
  requireAnswering,
  throughTheBroker,
  visit,
} from "./composition.ts";
import { mobileSplitFlow } from "./mobile-split-flow.ts";
import { part } from "./parts.ts";
import {
  SUITE_CLIENT_ID,
  asksSilently,
  clientsAskedFor,
  openTheSuitesClient,
  signInThroughTheSuite,
  signOutThroughTheSuite,
} from "./suite-client.ts";

/**
 * Runs a step that sends the browser from the candidate to the Broker, and
 * returns what it returned. Fails if the candidate asked for no client, or
 * for the suite's own: a candidate signing in through the suite's client
 * would cross nothing.
 */
async function asTheCandidate<T>(
  page: Page,
  candidate: BrokeredApp,
  step: () => Promise<T>,
): Promise<T> {
  const { result, clients: asked } = await clientsAskedFor(page, step);
  expect(
    asked,
    `${candidate.name} never sent an authorization request to the Broker`,
  ).not.toHaveLength(0);
  expect(
    asked,
    `${candidate.name} signed in through the Conformance Suite's own client`,
  ).not.toContain(SUITE_CLIENT_ID);
  return result;
}

/** Signs in at the candidate through the Broker, and returns once the Person
 *  is in. Given no Person, a sign-in form on the way is a failure. */
async function signInAtTheCandidate(
  page: Page,
  candidate: BrokeredApp,
  person?: Person,
): Promise<BrokerVisit> {
  return asTheCandidate(page, candidate, async () => {
    await sendToTheBroker(page, candidate);
    const broker = await throughTheBroker(page, person);
    await candidate.arrive(page);
    return broker;
  });
}

/** The Person's first sign-in of a case. A fresh browser holds no Broker
 *  session, so it is a real one, and without it no later arrival proves
 *  anything. */
function expectARealSignIn(broker: BrokerVisit): void {
  expect(broker.askedForPassword, "asked for a password").toBe(true);
}

/** Registers the Conformance Suite for one candidate: the crossing, which
 *  every candidate has, then each part its descriptor gives or declares
 *  absent. */
export function conformanceSuite(candidate: BrokeredApp): void {
  describe(`${candidate.name}, checked by the Conformance Suite`, () => {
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
    describe("closed registration", () => {
      part(candidate.registration, (present) =>
        closedRegistration(candidate, browser, present),
      );
    });
    describe("existing accounts", () => {
      part(candidate.existingAccounts, (present) =>
        existingAccounts(candidate, browser, present),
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
