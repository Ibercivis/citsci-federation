/** What this part checks, and until when:
 *  `docs/specs/spec-shared-identification.md`, "Existing accounts". */

import { describe, expect, it } from "vitest";
import type { Browser, Page } from "playwright";
import type { BrokeredApp } from "./descriptor.ts";
import { BROKER_HOST, claim, navigating, visit } from "./composition.ts";
import { type Part, casesWhile, partWhile } from "./parts.ts";
import type { SwitchState } from "./switch.ts";

/** An invented account from the application's seed data, never a real one. */
export interface ExistingAccount {
  email: string;
  password: string;
  /** Text on the application's profile page that names this account and no
   *  other. */
  shownAs: string;
  /** The label of the address field on the sign-in form, for a site that does
   *  not show English to the suite's browser. By default, "Email". */
  emailLabel?: string | RegExp;
  /** The same for the password field. By default, "Password". It must match that
   *  field and no other. */
  passwordLabel?: string | RegExp;
}

/** The page is also visited after the Cutover, because old links and mails still
 *  point there. */
export interface Registration {
  signUpPath: string;
}

/** An application that closes its registration at all times declares it absent,
 *  until its switch closes it. */
export interface ExistingAccounts extends ExistingAccount {
  registration: Part<Registration>;
}

/** Not "Confirm password", and not a "Show password" toggle. The asterisk is for
 *  a required field, as in MUI's "Password *": `getByLabel` reads the whole text
 *  of a label, `aria-hidden` parts included. */
const PASSWORD_LABEL = /^\s*Password\s*\*?\s*$/;

export function signInLabels(account: ExistingAccount): {
  email: string | RegExp;
  password: string | RegExp;
} {
  return {
    email: account.emailLabel ?? "Email",
    password: account.passwordLabel ?? PASSWORD_LABEL,
  };
}

export async function expectTheProfileOf(
  page: Page,
  candidate: BrokeredApp,
  account: ExistingAccount,
): Promise<void> {
  const { base, profilePath } = candidate;
  await page.goto(`${base}${profilePath}`);
  // A responsive page can have a hidden copy, for another screen size, before
  // the one it shows.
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
              // The sign-in page has a password field too, so the address is
              // checked below.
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
