/** What this part checks: `docs/specs/spec-shared-identification.md`,
 *  "The closed state". */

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
  account: ExistingAccount;
  /** No account has this address. A registration sends it, because with the
   *  switch open too, an application can refuse an address that has an account. */
  newAddress: string;
}

/** One way in at the application's API, or at a route that a form posts to. */
export interface WayIn {
  /** Sends the request that the application's own client sends. It is valid,
   *  except for what only a third party can give, such as a Google token. An
   *  application can check the request before its switch, and then the answer
   *  to an invalid one is not `refusal`. */
  attempt(trying: Trying): Promise<Response>;
  /** Matches the body of the switch's refusal, for example its code, and the
   *  body of no other error. */
  refusal: RegExp;
}

export interface ClosedRegistration extends Registration, WayIn {}

export interface ClosedState {
  /** An account from before the Broker. The suite registers a Person at the
   *  Broker with its address, so no other test may register that address with
   *  another password. */
  account: ExistingAccount;
  /** Absent only if the application never had its own registration. */
  registration: Part<ClosedRegistration>;
  passwordSignIn: WayIn;
  /** The request for the reset mail, for the account's address. */
  passwordReset: WayIn;
  /** The sign-in providers that the application uses without the Broker. Each
   *  key is the name that the provider's button shows, such as "Google". */
  ownProviders: Part<Record<string, WayIn>>;
  /** The name of the link or button to registration on the sign-in page, for a
   *  site that does not show English to the suite's browser. A string matches
   *  any name that contains it, in any letter case. */
  registrationOffer?: string | RegExp;
  /** The same for the password reset. */
  passwordResetOffer?: string | RegExp;
}

const AN_OFFER_TO_REGISTER = /sign ?up|register|create (an |your )?account/i;

const AN_OFFER_TO_RESET = /forgot|reset/i;

/** A link to the application on Google Play is not a way in. */
const AN_OFFER_OF_GOOGLE = /google(?! play)/i;

function namesOf(providers: Part<Record<string, WayIn>> | undefined): string[] {
  if (typeof providers !== "object" || providers === null) return [];
  return "absent" in providers ? [] : Object.keys(providers);
}

const QUOTED = 300;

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
  // No type checks an outside descriptor (`parts.ts`). One without an account
  // must fail its cases, not the collection of the file.
  const email: string = account?.email ?? "the account from before the Broker";
  const trying = (): Trying => ({ account, newAddress: freshAddress() });

  // Google is always looked for, because a descriptor can forget to name it.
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
        // A front end can show the offer before its API says which forms to show.
        await candidate.ibercivisOffer(page).waitFor();
        await page.waitForLoadState("networkidle");

        await claim(
          `ADR-0027: ${name}'s sign-in page shows no password field`,
          async () => {
            // By label and by type, because each finds a field that the other
            // can miss.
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
              // The old address can lead to the sign-in page. Another case
              // checks the password field there.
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
              // The Broker shows its sign-in page first, with a link to its
              // registration.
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
