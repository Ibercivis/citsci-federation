import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Browser } from "playwright";
import { WALKED, sendToTheBroker } from "./apps.ts";
import {
  BROKER_HOST,
  claim,
  hostOf,
  launch,
  requireAnswering,
  visit,
} from "./composition.ts";

/**
 * ADR-0007: a Brokered App no longer creates accounts. A newcomer is sent to
 * the Broker, which is where an account is made now.
 *
 * The Broker cannot see this and seam 1 cannot either: it is an absence on
 * the application's own pages, and on Geonity those pages exist only once
 * JavaScript has run.
 */

/** What a Person would read as an offer to make an account here. */
const AN_OFFER_TO_REGISTER = /sign ?up|register|create (an |your )?account/i;

let browser: Browser;

beforeAll(async () => {
  await requireAnswering(WALKED.map((app) => app.base));
  browser = await launch();
});

afterAll(async () => {
  await browser?.close();
});

describe.each(WALKED)("$name, closed to registration", (app) => {
  it("offers no way to create an account on its sign-in page", async () => {
    const { page, close } = await visit(browser);
    try {
      await claim(
        `ADR-0007: ${app.name}'s sign-in page offers no registration`,
        async () => {
          await page.goto(`${app.base}${app.signInPath}`);
          await app.ibercivisOffer(page).waitFor();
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

  it("answers its old registration address with no form, and sends a newcomer to the Broker", async () => {
    const { page, close } = await visit(browser);
    try {
      await claim(
        `ADR-0007: ${app.name}'s old registration address creates nothing`,
        async () => {
          await page.goto(`${app.base}${app.signUpPath}`);
          await app.ibercivisOffer(page).waitFor();
          // Either it leads to the sign-in page, whose password field is for
          // signing in, or what it serves has no field to choose one in. Both
          // are closed.
          const atSignIn = new URL(page.url()).pathname === app.signInPath;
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
        `ADR-0007: ${app.name} sends a newcomer to the Broker`,
        async () => {
          await sendToTheBroker(page, app, app.signUpPath);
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
});
