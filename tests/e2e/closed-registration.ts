/**
 * The Conformance Suite's closed-registration part. ADR-0027: from the Cutover,
 * a Brokered App creates no accounts of its own. It sends a newcomer to the
 * Broker, which creates the account.
 *
 * The Broker cannot see this and seam 1 cannot either: it is an absence on
 * the application's own pages, and on Geonity those pages exist only once
 * JavaScript has run.
 */

import { expect, it } from "vitest";
import type { Browser } from "playwright";
import { sendToTheBroker } from "./apps.ts";
import type { BrokeredApp } from "./descriptor.ts";
import { BROKER_HOST, claim, hostOf, visit } from "./composition.ts";

/** What the suite needs from a candidate that created accounts before the
 *  Broker. */
export interface ClosedRegistration {
  /** Where a Person used to create an account. Old links and mails still
   *  point there. */
  signUpPath: string;
}

/** What a Person would read as an offer to make an account here. */
const AN_OFFER_TO_REGISTER = /sign ?up|register|create (an |your )?account/i;

/** Registers the part's cases, inside the `describe` that names it. */
export function closedRegistration(
  candidate: BrokeredApp,
  browser: () => Browser,
  { signUpPath }: ClosedRegistration,
): void {
  const { name, base, signInPath } = candidate;

  it(`offers no way to create an account on ${name}'s sign-in page`, async () => {
    const { page, close } = await visit(browser());
    try {
      await claim(
        `ADR-0027: ${name}'s sign-in page offers no registration`,
        async () => {
          await page.goto(`${base}${signInPath}`);
          await candidate.ibercivisOffer(page).waitFor();
          for (const role of ["link", "button"] as const) {
            await expect(
              page.getByRole(role, { name: AN_OFFER_TO_REGISTER }).all(),
              `a ${role} offering to register`,
            ).resolves.toHaveLength(0);
          }
        },
      );
    } finally {
      await close();
    }
  });

  it(`answers ${name}'s old registration address with no form, and sends a newcomer to the Broker`, async () => {
    const { page, close } = await visit(browser());
    try {
      await claim(
        `ADR-0027: ${name}'s old registration address creates nothing`,
        async () => {
          await page.goto(`${base}${signUpPath}`);
          await candidate.ibercivisOffer(page).waitFor();
          // Either it leads to the sign-in page, whose password field is for
          // signing in, or what it serves has no field to choose one in. Both
          // are closed.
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

      await claim(
        `ADR-0027: ${name} sends a newcomer to the Broker`,
        async () => {
          await sendToTheBroker(page, candidate, signUpPath);
          expect(hostOf(page), "the Broker's own page").toBe(BROKER_HOST);
          // A fresh browser holds no session, so the Broker shows its sign-in
          // page, and the newcomer's way in is the registration it offers.
          await page.getByRole("link", { name: /register/i }).waitFor();
        },
      );
    } finally {
      await close();
    }
  });
}
