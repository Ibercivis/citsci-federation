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

import type { Frame, Locator, Page } from "playwright";
import { configured } from "../broker.ts";
import { BROKER_HOST, navigating, setting } from "./composition.ts";

/** An account an application held before the Broker, from its own seed
 *  command: an invented person on a `.invalid` address. */
export interface ExistingAccount {
  email: string;
  password: string;
  /** What the application's profile page shows that names this account and
   *  no other. */
  shownAs: string;
}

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
  /** The page where a signed-in Person sees their own account. */
  profilePath: string;
  /** Signs in the way it did before the Broker, with an address and a
   *  password at the application's own form (ADR-0007). */
  existingAccount: ExistingAccount;
  /** Uses the application the way it allows without an account, and returns
   *  once the page has answered the anonymous visitor (ADR-0006). The answer
   *  may be that there is nothing left to do: a used composition runs out
   *  (ADR-0020). */
  useAnonymously(page: Page): Promise<void>;
  /** Back from the Broker: finishes whatever the application asks of a
   *  Person on arrival that is not a sign-in, and returns once they are in. */
  arrive(page: Page): Promise<void>;
  /** The Person Identifier, read where the application shows it to the
   *  Person it belongs to. */
  personIdentifier(page: Page): Promise<string>;
  /** Does what a signed-in Person does to sign out, up to and including the
   *  last press. `signOutAt` waits for what follows. */
  pressSignOut(page: Page): Promise<void>;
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
  profilePath: "/user-profile/",
  existingAccount: {
    email: setting(
      "LOSTATNIGHT_EXISTING_EMAIL",
      "volunteer1@lostatnight.invalid",
    ),
    password: setting("LOSTATNIGHT_EXISTING_PASSWORD", "devpass12345"),
    shownAs: setting(
      "LOSTATNIGHT_EXISTING_SHOWN_AS",
      "volunteer1@lostatnight.invalid",
    ),
  },

  async useAnonymously(page) {
    // The task page asks for a photo to georeference once it loads. While one
    // is left, it opens the photo's details. When none is, it says so. A used
    // composition runs out (ADR-0020), so either answer counts. The notice
    // that the visitor takes part anonymously is in the details whether or
    // not they open: the server renders it only for a visitor without an
    // account.
    const anonymousNotice = page.getByText("You're participating anonymously");
    await page.goto(`${this.base}/gettask`);
    await anonymousNotice
      .or(page.getByText("No more tasks available right now"))
      .filter({ visible: true })
      .waitFor();
    await anonymousNotice.waitFor({ state: "attached" });
  },

  async arrive(page) {
    // Nothing of its own to ask: the callback signs the Person in and
    // redirects to the home page.
    await page.waitForURL((url) => !url.pathname.includes("/oidc/"));
  },

  async personIdentifier(page) {
    await page.goto(`${this.base}${this.profilePath}`);
    return (await page.locator(".ibercivis-account-id").innerText()).trim();
  },

  async pressSignOut(page) {
    // The profile offers "Log out", which leads to a page that asks once more.
    await page.goto(`${this.base}${this.profilePath}`);
    await navigating(page, () =>
      page.getByRole("link", { name: "Log out" }).click(),
    );
    await page.getByRole("button", { name: "Sign out" }).click();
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
  profilePath: "/profile",
  // The profile shows a name and not the address, so the name is what tells
  // this account from another.
  existingAccount: {
    email: setting("GEONITY_EXISTING_EMAIL", "ada@geonity.invalid"),
    password: setting("GEONITY_EXISTING_PASSWORD", "devpass12345"),
    shownAs: setting("GEONITY_EXISTING_SHOWN_AS", "Ada Monegros"),
  },

  async useAnonymously(page) {
    // A project's public map, which its stewards share as a link. Which
    // projects have one is read from the public project list, the same
    // anonymous request any visitor's browser could make.
    const url = `${configured("GEONITY_API_BASE_URL")}/api/project/`;
    const response = await fetch(url, { signal: AbortSignal.timeout(5_000) });
    if (!response.ok) {
      throw new Error(
        `The project list at ${url} answered ${response.status}.`,
      );
    }
    const body: unknown = await response.json();
    if (!Array.isArray(body)) {
      throw new Error(`The project list at ${url} is not a list.`);
    }
    const shared = body.find(
      (project: unknown): project is { id: number; name: string } =>
        typeof project === "object" &&
        project !== null &&
        "public_map" in project &&
        project.public_map === true &&
        "id" in project &&
        typeof project.id === "number" &&
        "name" in project &&
        typeof project.name === "string",
    );
    if (!shared) throw new Error(`No project at ${url} has a public map.`);
    await page.goto(`${this.base}/map/${shared.id}`);
    await page.getByText(shared.name).first().waitFor();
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
    await page.goto(`${this.base}${this.profilePath}`);
    return (await page.getByLabel("Ibercivis account").innerText()).trim();
  },

  async pressSignOut(page) {
    // "Logout" is in the menu behind the Person's initials. Initials are the
    // button's only name, and they are whatever the account holds, so it is
    // found by its place: the header's second menu, after the language one.
    // It renders only once the app knows the Person is signed in, so the
    // click waits for it rather than opening the language menu meanwhile.
    await page.goto(`${this.base}/`);
    await page
      .getByRole("banner")
      .locator("button[aria-haspopup=menu]")
      .nth(1)
      .click();
    await page.getByRole("menuitem", { name: "Logout" }).click();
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

/**
 * Signs a signed-in Person out of an application, and returns once the
 * browser has been through the Broker and is back on the application's host.
 *
 * Fails when the browser never reaches the Broker, which is a sign-out that
 * leaves the Broker session standing, and when it stays there, which is the
 * Broker asking the Person to confirm (ADR-0025 sends `id_token_hint` so that
 * it does not). A redirect the browser follows without showing it still
 * counts as reaching the Broker: the request is what is watched.
 */
export async function signOutAt(page: Page, app: BrokeredApp): Promise<void> {
  const appHost = new URL(app.base).host;
  const isMain = (frame: Frame) => frame === page.mainFrame();
  let reachedTheBroker = false;
  const toTheBroker = page.waitForRequest((request) => {
    reachedTheBroker ||=
      request.isNavigationRequest() &&
      isMain(request.frame()) &&
      new URL(request.url()).host === BROKER_HOST;
    return reachedTheBroker;
  });
  const back = page.waitForEvent("framenavigated", {
    predicate: (frame) =>
      reachedTheBroker &&
      isMain(frame) &&
      new URL(frame.url()).host === appHost,
  });
  // Observed now, so a failure to reach the Broker below does not leave this
  // wait to reject with nobody listening. Awaiting it later still throws.
  back.catch(() => undefined);

  await app.pressSignOut(page);

  try {
    await toTheBroker;
  } catch (cause) {
    throw new Error(
      `Signing out at ${app.name} never sent the browser to the Broker; it ` +
        `is at ${page.url()}.`,
      { cause },
    );
  }
  try {
    await back;
  } catch (cause) {
    throw new Error(
      `Signing out at ${app.name} reached the Broker and did not come back: ` +
        `the browser is at ${page.url()}.`,
      { cause },
    );
  }
}

/** Where story 14 is walked: a sign-in at the first, an arrival at the
 *  second. Story 17 walks the same two, a sign-out at one and a sign-in asked
 *  for at both. Two are enough for either claim, and every application added
 *  later holds them the same way. */
export const SINGLE_SIGN_ON: readonly [BrokeredApp, BrokeredApp] = [
  LOSTATNIGHT,
  GEONITY,
];

/** The applications the Conformance Suite checks in the composition, one run
 *  each (ADR-0029). One of each shape a Brokered App's sign-in takes
 *  (ADR-0030). */
export const CANDIDATES: readonly BrokeredApp[] = [LOSTATNIGHT, GEONITY];

/** Where every other claim is walked, one case per application. The same two
 *  for now, on purpose: a list of every integrated application would grow
 *  with each one, and each claim is about how an application behaves, not
 *  about how many there are. */
export const WALKED: readonly BrokeredApp[] = [LOSTATNIGHT, GEONITY];
