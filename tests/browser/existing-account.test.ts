import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Browser } from "playwright";
import { WALKED } from "./apps.ts";
import {
  BROKER_HOST,
  claim,
  launch,
  navigating,
  requireAnswering,
  visit,
} from "./composition.ts";

/**
 * ADR-0007: an account that existed before the Broker signs in the way it
 * always did, at the application's own form, and the Broker never hears of
 * it. Closing registration took nothing away from the people already there.
 */

let browser: Browser;

beforeAll(async () => {
  await requireAnswering(WALKED.map((app) => app.base));
  browser = await launch();
});

afterAll(async () => {
  await browser?.close();
});

describe.each(WALKED)("$name, for an account from before the Broker", (app) => {
  it("signs it in at its own form, without the Broker", async () => {
    const { page, requested, close } = await visit(browser);
    const account = app.existingAccount;
    try {
      await claim(
        `ADR-0007: ${account.email} signs in at ${app.name} the old way`,
        async () => {
          await page.goto(`${app.base}${app.signInPath}`);
          await page.getByLabel("Email").fill(account.email);
          const password = page.getByLabel("Password", { exact: true });
          await password.fill(account.password);
          await navigating(page, () => password.press("Enter"));

          await page.goto(`${app.base}${app.profilePath}`);
          await page.getByText(account.shownAs).first().waitFor();
          expect(
            new URL(page.url()).pathname,
            "the profile, not the sign-in page",
          ).toBe(app.profilePath);
        },
      );

      await claim(
        `ADR-0007: ${app.name} signs an existing account in without the Broker`,
        async () => {
          expect([...requested], "hosts requested").not.toContain(BROKER_HOST);
        },
      );
    } finally {
      await close();
    }
  });
});
