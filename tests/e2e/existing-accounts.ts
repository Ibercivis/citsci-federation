/**
 * The Conformance Suite's existing-accounts part, run with the switch open.
 * ADR-0027: until the Cutover, an account that existed before the Broker signs
 * in at the application's own form, as before, and the browser sends no request
 * to the Broker. The application also still offers its own registration. After
 * the Cutover that form is closed, and this part is removed.
 */

import { describe, expect, it } from "vitest";
import type { Browser, Page } from "playwright";
import type { BrokeredApp } from "./descriptor.ts";
import { BROKER_HOST, claim, navigating, visit } from "./composition.ts";
import { type Part, casesWhile, partWhile } from "./parts.ts";
import type { SwitchState } from "./switch.ts";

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

/** Where a Person creates an account of the application's own. Old links and
 *  mails still point there after the Cutover. */
export interface Registration {
  signUpPath: string;
}

/** What the suite needs for the part: the account, and the registration that
 *  the application still offers. An application that closes its registration
 *  at all times declares the registration absent until the switch closes it. */
export interface ExistingAccounts extends ExistingAccount {
  registration: Part<Registration>;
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

/** Opens the candidate's profile page and returns once it shows the account.
 *  Fails when the candidate sends the browser elsewhere, such as to its
 *  sign-in page. */
export async function expectTheProfileOf(
  page: Page,
  candidate: BrokeredApp,
  account: ExistingAccount,
): Promise<void> {
  const { base, profilePath } = candidate;
  await page.goto(`${base}${profilePath}`);
  // Visible, and not merely first: a responsive page can render a hidden copy
  // for another screen size before the one shown.
  await page
    .getByText(account.shownAs)
    .filter({ visible: true })
    .first()
    .waitFor();
  expect(
    new URL(page.url()).pathname,
    "the profile, not the sign-in page",
  ).toBe(profilePath);
}

/** Registers the part's cases, inside the `describe` that names it. */
export function existingAccounts(
  candidate: BrokeredApp,
  browser: () => Browser,
  run: SwitchState,
  account: ExistingAccounts,
): void {
  const { name, base, signInPath } = candidate;

  casesWhile("open", run, () => {
    it(`signs an account from before the Broker in at ${name}'s own form, without the Broker`, async () => {
      const { page, requested, close } = await visit(browser());
      try {
        await claim(
          `ADR-0027: ${account.email} signs in at ${name} the old way`,
          async () => {
            const labels = signInLabels(account);
            await page.goto(`${base}${signInPath}`);
            await page.getByLabel(labels.email).fill(account.email);
            const password = page.getByLabel(labels.password);
            await password.fill(account.password);
            await navigating(page, () => password.press("Enter"));
            await expectTheProfileOf(page, candidate, account);
          },
        );

        await claim(
          `ADR-0027: ${name} signs an existing account in without the Broker`,
          async () => {
            expect([...requested], "hosts requested").not.toContain(
              BROKER_HOST,
            );
          },
        );
      } finally {
        await close();
      }
    });
  });

  describe("its own registration", () => {
    partWhile("open", run, account.registration, ({ signUpPath }) => {
      it(`offers ${name}'s own registration at ${signUpPath}`, async () => {
        const { page, close } = await visit(browser());
        try {
          await claim(
            `ADR-0027: ${name} keeps its own registration until the Cutover`,
            async () => {
              await page.goto(`${base}${signUpPath}`);
              // A field to choose a password in: the form that creates an
              // account. The sign-in page has one too, for signing in, so a
              // page that went on there fails on its address below.
              await page
                .locator("input[type=password]")
                .filter({ visible: true })
                .first()
                .waitFor();
              expect(
                new URL(page.url()).pathname,
                "the registration page, not the sign-in page",
              ).toBe(signUpPath);
            },
          );
        } finally {
          await close();
        }
      });
    });
  });
}
