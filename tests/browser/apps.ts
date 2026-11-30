/**
 * The Brokered Apps the browser tests walk, one entry each.
 *
 * An entry is everything a case needs to know about one application: where it
 * lives, how a Person is sent to the Broker from it, and where it shows the
 * Person Identifier. The cases themselves name no application, so adding one
 * is an entry here and a place in the lists at the bottom.
 *
 * Every entry reads the labels a Person reads, in English. A label that moves
 * fails the claim that reads it, which `claim` in `composition.ts` names.
 */

import type { Page } from "playwright";
import { configured } from "../broker.ts";
import { navigating } from "./composition.ts";

export interface BrokeredApp {
  /** The name a Person knows it by. */
  name: string;
  /** The address of its web front end. */
  base: string;
  /** Opens the application's sign-in page and presses its button for an
   *  Ibercivis account. Returns once the browser has left that page. */
  sendToTheBroker(page: Page): Promise<void>;
  /** Back from the Broker: finishes whatever the application asks of a
   *  Person on arrival that is not a sign-in, and returns once they are in. */
  arrive(page: Page): Promise<void>;
  /** The Person Identifier, read where the application shows it to the
   *  Person it belongs to. */
  personIdentifier(page: Page): Promise<string>;
}

/** LostAtNight: Django and django-allauth, rendered on the server. */
export const LOSTATNIGHT: BrokeredApp = {
  name: "LostAtNight",
  base: configured("LOSTATNIGHT_BASE_URL"),

  async sendToTheBroker(page) {
    await page.goto(`${this.base}/accounts/login/`);
    await navigating(page, () =>
      page.getByRole("link", { name: "Ibercivis", exact: true }).click(),
    );
  },

  async arrive(page) {
    // Nothing of its own to ask: the callback signs the Person in and
    // redirects to the home page.
    await page.waitForURL((url) => !url.pathname.includes("/oidc/"));
  },

  async personIdentifier(page) {
    await page.goto(`${this.base}/user-profile/`);
    return (await page.locator(".ibercivis-account-id").innerText()).trim();
  },
};

/** Geonity: a React single-page app over a Django API. Its sign-in and its
 *  registration page exist only once JavaScript has run. */
export const GEONITY: BrokeredApp = {
  name: "Geonity",
  base: configured("GEONITY_WEB_BASE_URL"),

  async sendToTheBroker(page) {
    await page.goto(`${this.base}/login`);
    await navigating(page, () =>
      page
        .getByRole("button", { name: "Sign in with your Ibercivis account" })
        .click(),
    );
  },

  async arrive(page) {
    // The callback page redeems the code through the API, then either goes
    // home or, for an account it has just created, asks for the
    // application's own terms first. Those are Geonity's, not a sign-in.
    const terms = page.getByRole("button", { name: "Accept and continue" });
    await Promise.race([
      terms.waitFor(),
      page.waitForURL((url) => url.pathname === "/"),
    ]);
    if (await terms.isVisible()) {
      for (const box of await page.getByRole("checkbox").all()) {
        await box.check();
      }
      await terms.click();
      await page.waitForURL((url) => url.pathname === "/");
    }
  },

  async personIdentifier(page) {
    await page.goto(`${this.base}/profile`);
    return (await page.getByLabel("Ibercivis account").innerText()).trim();
  },
};

/** Where story 14 is walked: a sign-in at the first, an arrival at the
 *  second. Two are enough for the claim, and every application added later
 *  holds it the same way. */
export const SINGLE_SIGN_ON: readonly [BrokeredApp, BrokeredApp] = [
  LOSTATNIGHT,
  GEONITY,
];
