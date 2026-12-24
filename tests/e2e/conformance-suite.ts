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
import { part } from "./parts.ts";
import {
  asksSilently,
  openTheSuitesClient,
  signInThroughTheSuite,
  signOutThroughTheSuite,
} from "./suite-client.ts";
import type { SwitchState } from "./switch.ts";

export interface CandidateRun {
  candidate: BrokeredApp;
  run: SwitchState;
}

export function conformanceSuite(
  candidate: BrokeredApp,
  run: SwitchState,
): void {
  describe(`${candidate.name}, with the switch ${run}, checked by the Conformance Suite`, () => {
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
      part(candidate.existingAccounts, (present) =>
        existingAccounts(candidate, browser, run, present),
      );
    });
    describe("the closed state", () => {
      part(candidate.closedState, (present) =>
        closedState(candidate, browser, run, present),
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

/** The four checks of ADR-0029, "The suite crosses to a client of its own". */
function theCrossing(candidate: BrokeredApp, browser: () => Browser): void {
  const { name } = candidate;

  describe("the crossing", () => {
    let closeTheSuitesClient: (() => Promise<void>) | undefined;

    beforeAll(async () => {
      closeTheSuitesClient = await openTheSuitesClient();
    });

    // Closed with the crossing, because the closed-state part of the same
    // candidate opens the same port.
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

        // This also fails if the candidate kept its own session, but only where
        // the sign-in page sends a signed-in Person elsewhere. Geonity's does not.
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
        // The Person never enters the candidate in this case. It would keep its
        // own session after a sign-out elsewhere (ADR-0025, half 2), and its
        // sign-in page could then let them in unasked.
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
