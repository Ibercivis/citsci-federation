/**
 * The Conformance Suite's closed-state part, run with the switch closed: the
 * state after the Cutover (ADR-0027). Every way in of the application's own
 * is refused or absent, on its pages and at its API. A newcomer is sent to
 * the Broker, which creates the account. An account from before the Broker is
 * reached through the Broker, as the same Person.
 *
 * The Broker cannot see the refusals: they are on the application's own
 * pages and routes. On Geonity those pages exist only once JavaScript has
 * run.
 */

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Browser, Page } from "playwright";
import { PERSON_IDENTIFIER } from "../broker.ts";
import { CONFORMANCE_SUITE_CLIENT } from "../clients.ts";
import { freshAddress, thePersonAt } from "../registering.ts";
import {
  expectARealSignIn,
  sendToTheBroker,
  signInAtTheCandidate,
} from "./apps.ts";
import type { BrokeredApp } from "./descriptor.ts";
import { BROKER_HOST, claim, hostOf, visit } from "./composition.ts";
import {
  type ExistingAccount,
  type Registration,
  expectTheProfileOf,
  signInLabels,
} from "./existing-accounts.ts";
import { type Part, casesWhile, partWhile } from "./parts.ts";
import { openTheSuitesClient, signInThroughTheSuite } from "./suite-client.ts";
import type { SwitchState } from "./switch.ts";

export interface Trying {
  /** The account from before the Broker, for a sign-in or a reset. */
  account: ExistingAccount;
  /** An address that no account has, for a registration. A registration at
   *  the account's address would be refused with the switch open too. */
  newAddress: string;
}

/** One way in at the application's API, or at a route a form posts to. */
export interface WayIn {
  /** Sends the request that the application's own client sends for this way
   *  in, and returns the answer. With the switch open, the application would
   *  accept it, except where only a third party can make the request valid,
   *  as with a Google token. A malformed request is refused in both states,
   *  so its refusal shows nothing. */
  attempt(trying: Trying): Promise<Response>;
  /** What the body of the switch's refusal holds, such as its code. A 4xx
   *  answer without it is some other error: a request the application
   *  refuses whatever the state of its switch. */
  refusal: RegExp;
}

/** The application's own registration: the page that offered it, and the
 *  request its form sends. */
export interface ClosedRegistration extends Registration, WayIn {}

export interface ClosedState {
  /** An account from before the Broker, the same one the existing-accounts
   *  part signs in. The suite registers a Person at the Broker with this
   *  address, so the address is one that no other test registers. */
  account: ExistingAccount;
  /** An application that never had its own registration declares it
   *  absent. */
  registration: Part<ClosedRegistration>;
  passwordSignIn: WayIn;
  /** Asking for a password reset for the account's address: a sign-in by
   *  another name. */
  passwordReset: WayIn;
  /** The application's own sign-in providers, such as Google or JOGL, which
   *  do not pass through the Broker. Each is keyed by the name that its
   *  button shows. An application without one declares the part absent. */
  ownProviders: Part<Record<string, WayIn>>;
  /** The names of the sign-in page's links to registration and to the
   *  password reset, for a site that does not show English. */
  registrationOffer?: string | RegExp;
  passwordResetOffer?: string | RegExp;
}

const AN_OFFER_TO_REGISTER = /sign ?up|register|create (an |your )?account/i;

const AN_OFFER_TO_RESET = /forgot|reset/i;

/** What a Person would read as the application's own Google button. A link
 *  to the application's page on Google Play is no sign-in. */
const AN_OFFER_OF_GOOGLE = /google(?! play)/i;

function namesOf(providers: Part<Record<string, WayIn>> | undefined): string[] {
  if (typeof providers !== "object" || providers === null) return [];
  return "absent" in providers ? [] : Object.keys(providers);
}

const QUOTED = 300;

/** Holds that the page has no link or button with a name that matches. A
 *  string matches any name that contains it, in any letter case. */
async function expectNoOffer(
  page: Page,
  offer: RegExp | string,
): Promise<void> {
  for (const role of ["link", "button"] as const) {
    await expect(
      page.getByRole(role, { name: offer }).all(),
      `a ${role} named ${offer}`,
    ).resolves.toHaveLength(0);
  }
}

/** Sends one way in and holds it refused by the switch: a 4xx answer whose
 *  body matches the refusal. A 2xx or 3xx answer let the request through. A
 *  5xx answer is a crash, which a Person reads as "try again later", not as a
 *  closed door. */
export async function expectRefused(
  what: string,
  wayIn: WayIn,
  trying: Trying,
): Promise<void> {
  if (typeof wayIn?.attempt !== "function") {
    throw new Error(`The descriptor gives no attempt for ${what}.`);
  }
  if (!(wayIn.refusal instanceof RegExp)) {
    throw new Error(`The descriptor gives no refusal for ${what}.`);
  }
  const answer = await wayIn.attempt(trying);
  const body = await answer.text();
  const after = answer.redirected ? ` after a redirect to ${answer.url}` : "";
  expect(
    !answer.redirected &&
      answer.status >= 400 &&
      answer.status < 500 &&
      wayIn.refusal.test(body),
    `${what} answered ${answer.status}${after}, not the switch's refusal ` +
      `${wayIn.refusal}: ${body.slice(0, QUOTED)}`,
  ).toBe(true);
}

export function closedState(
  candidate: BrokeredApp,
  browser: () => Browser,
  run: SwitchState,
  closed: ClosedState,
): void {
  const { name, base, signInPath } = candidate;
  const { account } = closed;
  // The titles are written while the suite is collected. A descriptor
  // written outside this repository is not held by the type, so one without
  // an account fails its cases, not the collection of the whole file.
  const email: string = account?.email ?? "the account from before the Broker";
  const trying = (): Trying => ({ account, newAddress: freshAddress() });

  // A Google button fails the case even when the descriptor gives no
  // Google: a forgotten Google is the likeliest provider to slip through.
  const providerOffers: Array<[string, RegExp | string]> = [
    ["ADR-0027: the application's own Google", AN_OFFER_OF_GOOGLE],
    ...namesOf(closed.ownProviders)
      .filter((provider) => !AN_OFFER_OF_GOOGLE.test(provider))
      .map((provider): [string, string] => [
        `ADR-0027: the application's own ${provider}`,
        provider,
      ]),
  ];

  casesWhile("closed", run, () => {
    it(`offers only the Ibercivis account on ${name}'s sign-in page`, async () => {
      const { page, close } = await visit(browser());
      try {
        await page.goto(`${base}${signInPath}`);
        // The offer can show before the API has said which forms to show, so
        // wait for the page's requests before looking for what is absent.
        await candidate.ibercivisOffer(page).waitFor();
        await page.waitForLoadState("networkidle");

        await claim(
          `ADR-0027: ${name}'s sign-in page shows no password field`,
          async () => {
            // By the label, as the existing-accounts part finds the field, and
            // by its type: either one alone misses a field the other finds.
            const password = page
              .getByLabel(signInLabels(account).password)
              .or(page.locator("input[type=password]"))
              .filter({ visible: true });
            await expect(password.all()).resolves.toHaveLength(0);
          },
        );

        const offers: Array<[string, RegExp | string]> = [
          [
            "ADR-0027: registration",
            closed.registrationOffer ?? AN_OFFER_TO_REGISTER,
          ],
          [
            "ADR-0027: a password reset",
            closed.passwordResetOffer ?? AN_OFFER_TO_RESET,
          ],
          ...providerOffers,
        ];
        for (const [what, offer] of offers) {
          await claim(`${what} is not offered on ${name}'s sign-in page`, () =>
            expectNoOffer(page, offer),
          );
        }
      } finally {
        await close();
      }
    });

    it(`refuses ${email}'s password at ${name}'s API`, async () => {
      await claim(`ADR-0027: ${name} refuses a password sign-in`, () =>
        expectRefused("The password sign-in", closed.passwordSignIn, trying()),
      );
    });

    it(`refuses a password reset for ${email} at ${name}'s API`, async () => {
      await claim(`ADR-0027: ${name} refuses a password reset`, () =>
        expectRefused("The password reset", closed.passwordReset, trying()),
      );
    });

    describe("the account from before the Broker", () => {
      let closeTheSuitesClient: (() => Promise<void>) | undefined;

      beforeAll(async () => {
        closeTheSuitesClient = await openTheSuitesClient();
      });

      afterAll(async () => {
        await closeTheSuitesClient?.();
      });

      it(`brings ${email} into its account at ${name} through the Broker, as the same Person`, async () => {
        const { page, close } = await visit(browser());
        try {
          const person = await claim(
            `the Broker has a Person at ${account.email}`,
            async () => {
              const { address, password } = await thePersonAt(
                CONFORMANCE_SUITE_CLIENT,
                account.email,
              );
              return { username: address, password };
            },
          );

          await claim(
            `ADR-0027: ${account.email} arrives at ${name} through the Broker, into the account from before the Broker`,
            async () => {
              expectARealSignIn(
                await signInAtTheCandidate(page, candidate, person),
              );
              await expectTheProfileOf(page, candidate, account);
            },
          );

          const shown = await candidate.personIdentifier(page);
          const suite = await claim(
            `the Person leaves ${name} for the suite's client without signing in again`,
            () => signInThroughTheSuite(page),
          );

          await claim(
            `ADR-0002: the account from before the Broker shows the Person Identifier the Broker sends the suite's client`,
            async () => {
              expect(shown, `${name}'s`).toMatch(PERSON_IDENTIFIER);
              expect(suite.sub, "the suite's client's sub").toBe(shown);
            },
          );
        } finally {
          await close();
        }
      });
    });
  });

  describe("its own registration", () => {
    partWhile("closed", run, closed.registration, (registration) => {
      const { signUpPath } = registration;

      it(`answers ${name}'s old registration address with no form, and sends a newcomer to the Broker`, async () => {
        const { page, close } = await visit(browser());
        try {
          await claim(
            `ADR-0027: ${name}'s old registration address creates nothing`,
            async () => {
              await page.goto(`${base}${signUpPath}`);
              await candidate.ibercivisOffer(page).waitFor();
              await page.waitForLoadState("networkidle");
              // Either it leads to the sign-in page, whose password field the
              // case above checks, or what it serves has no field to choose a
              // password in. Both are closed.
              const atSignIn = new URL(page.url()).pathname === signInPath;
              const passwordFields = atSignIn
                ? []
                : await page.locator("input[type=password]").all();
              expect(
                passwordFields,
                `a password field at ${page.url()}`,
              ).toHaveLength(0);
            },
          );

          for (const [what, offer] of providerOffers) {
            await claim(
              `${what} is not offered at ${name}'s old registration address`,
              () => expectNoOffer(page, offer),
            );
          }

          await claim(
            `ADR-0027: ${name} sends a newcomer to the Broker`,
            async () => {
              await sendToTheBroker(page, candidate, signUpPath);
              expect(hostOf(page), "the Broker's own page").toBe(BROKER_HOST);
              // A fresh browser holds no session, so the Broker shows its
              // sign-in page, and the newcomer's way in is the registration
              // it offers.
              await page.getByRole("link", { name: /register/i }).waitFor();
            },
          );
        } finally {
          await close();
        }
      });

      it(`refuses a registration at ${name}'s API`, async () => {
        await claim(
          "ADR-0027: registration is closed at the API as well as on the web",
          () => expectRefused("Registration", registration, trying()),
        );
      });
    });
  });

  describe("its own providers", () => {
    partWhile("closed", run, closed.ownProviders, (providers) => {
      const named = Object.entries(providers);
      it("names at least one provider", () => {
        expect(
          named,
          "the providers it gives: with none, it declares the part absent",
        ).not.toHaveLength(0);
      });
      for (const [provider, wayIn] of named) {
        it(`refuses a sign-in with ${name}'s own ${provider} at its API`, async () => {
          await claim(
            `ADR-0027: ${name} refuses its own ${provider}, which bypasses the Broker`,
            () => expectRefused(`The ${provider} sign-in`, wayIn, trying()),
          );
        });
      }
    });
  });
}
