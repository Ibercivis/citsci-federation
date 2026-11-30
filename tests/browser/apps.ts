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

import type { Locator, Page } from "playwright";
import { configured } from "../broker.ts";
import { navigating } from "./composition.ts";

export interface BrokeredApp {
  /** The name a Person knows it by. */
  name: string;
  /** The address of its web front end. */
  base: string;
  /** Where a Person signs in. */
  signInPath: string;
  /** Where a Person used to create an account, before the Broker. Old links
   *  and mails still point there (ADR-0007). */
  signUpPath: string;
  /** What a Person presses on either of those two pages to go on with an
   *  Ibercivis account. */
  ibercivisOffer(page: Page): Locator;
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

  signInPath: "/accounts/login/",
  signUpPath: "/accounts/signup/",
  // "Ibercivis" on the sign-in page, "Sign in with your Ibercivis account"
  // on the page that replaced the sign-up form. Neither page has another.
  ibercivisOffer: (page) => page.getByRole("link", { name: /Ibercivis/ }),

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

  signInPath: "/login",
  signUpPath: "/register",
  ibercivisOffer: (page) =>
    page.getByRole("button", { name: "Sign in with your Ibercivis account" }),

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

/**
 * Opens one of an application's pages, its sign-in page unless told
 * otherwise, and presses its offer of an Ibercivis account. Returns once the
 * browser has left that page.
 */
export async function sendToTheBroker(
  page: Page,
  app: BrokeredApp,
  path: string = app.signInPath,
): Promise<void> {
  await page.goto(`${app.base}${path}`);
  // Once the offer is there, the page has settled wherever it was going:
  // Geonity's `/register` becomes `/login` without leaving the application.
  await app.ibercivisOffer(page).waitFor();
  await navigating(page, () => app.ibercivisOffer(page).click());
}

/** Where story 14 is walked: a sign-in at the first, an arrival at the
 *  second. Two are enough for the claim, and every application added later
 *  holds it the same way. */
export const SINGLE_SIGN_ON: readonly [BrokeredApp, BrokeredApp] = [
  LOSTATNIGHT,
  GEONITY,
];

/** Where every other claim is walked, one case per application. The same two
 *  for now, on purpose: a list of every integrated application would grow
 *  with each one, and each claim is about how an application behaves, not
 *  about how many there are. */
export const WALKED: readonly BrokeredApp[] = [LOSTATNIGHT, GEONITY];
