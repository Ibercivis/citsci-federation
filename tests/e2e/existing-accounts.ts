/**
 * The Conformance Suite's existing-accounts part. ADR-0007: an account that
 * existed before the Broker signs in the way it always did, at the
 * application's own form, and the Broker never hears of it. Closing
 * registration took nothing away from the people already there.
 */

import { expect, it } from "vitest";
import type { Browser } from "playwright";
import type { BrokeredApp } from "./descriptor.ts";
import { BROKER_HOST, claim, navigating, visit } from "./composition.ts";

/** An account an application held before the Broker, from its own seed
 *  command: an invented person on a `.invalid` address. */
export interface ExistingAccount {
  email: string;
  password: string;
  /** What the application's profile page shows that names this account and
   *  no other. */
  shownAs: string;
  /** The label of the address field on the sign-in form, for a site that
   *  does not show English to the suite's browser. Left out, "Email". */
  emailLabel?: string | RegExp;
  /** The label of the password field on the same form. Left out, "Password".
   *  It must name that field and no other. */
  passwordLabel?: string | RegExp;
}

/** The password field's label, and no other: not "Confirm password", not a
 *  "Show password" toggle. A required field's marker may follow it, as in
 *  MUI's "Password *": `getByLabel` reads the whole of a label's text, the
 *  `aria-hidden` asterisk included. */
const PASSWORD_LABEL = /^\s*Password\s*\*?\s*$/;

/** The labels to find the sign-in form's two fields by: the descriptor's,
 *  or the English ones. */
export function signInLabels(account: ExistingAccount): {
  email: string | RegExp;
  password: string | RegExp;
} {
  return {
    email: account.emailLabel ?? "Email",
    password: account.passwordLabel ?? PASSWORD_LABEL,
  };
}

/** Registers the part's cases, inside the `describe` that names it. */
export function existingAccounts(
  candidate: BrokeredApp,
  browser: () => Browser,
  account: ExistingAccount,
): void {
  const { name, base, signInPath, profilePath } = candidate;

  it(`signs an account from before the Broker in at ${name}'s own form, without the Broker`, async () => {
    const { page, requested, close } = await visit(browser());
    try {
      await claim(
        `ADR-0007: ${account.email} signs in at ${name} the old way`,
        async () => {
          const labels = signInLabels(account);
          await page.goto(`${base}${signInPath}`);
          await page.getByLabel(labels.email).fill(account.email);
          const password = page.getByLabel(labels.password);
          await password.fill(account.password);
          await navigating(page, () => password.press("Enter"));

          await page.goto(`${base}${profilePath}`);
          // Visible, and not merely first: a responsive page can render a
          // hidden copy for another screen size before the one shown.
          await page
            .getByText(account.shownAs)
            .filter({ visible: true })
            .first()
            .waitFor();
          expect(
            new URL(page.url()).pathname,
            "the profile, not the sign-in page",
          ).toBe(profilePath);
        },
      );

      await claim(
        `ADR-0007: ${name} signs an existing account in without the Broker`,
        async () => {
          expect([...requested], "hosts requested").not.toContain(BROKER_HOST);
        },
      );
    } finally {
      await close();
    }
  });
}
