/**
 * The Brokered Apps the Conformance Suite checks, one entry each.
 *
 * An entry is everything the suite needs to know about one candidate: where
 * it lives, how a Person is sent to the Broker from it, where it shows the
 * Person Identifier, and each part of the suite it has or declares absent
 * (`parts.ts`). The cases themselves name no application, so adding one is an
 * entry here and a place in `CANDIDATES` at the bottom.
 *
 * Every entry reads the labels a Person reads, in English. A label that moves
 * fails the claim that reads it, which `claim` in `composition.ts` names.
 */

import type { Frame, Locator, Page } from "playwright";
import { configured } from "../broker.ts";
import type { AnonymousUse } from "./anonymous-use.ts";
import type { ClosedRegistration } from "./closed-registration.ts";
import { BROKER_HOST, navigating, setting } from "./composition.ts";
import type { ExistingAccount } from "./existing-accounts.ts";
import type { MobileSplitFlow } from "./mobile-split-flow.ts";
import { type Part, absent } from "./parts.ts";

export interface BrokeredApp {
  /** The name a Person knows it by. */
  name: string;
  /** The address of its web front end. */
  base: string;
  /** Where a Person signs in. */
  signInPath: string;
  /** What a Person presses on the sign-in page, or at the old registration
   *  address, to go on with an Ibercivis account. */
  ibercivisOffer(page: Page): Locator;
  /** The page where a signed-in Person sees their own account. */
  profilePath: string;
  /** Registration, closed now that the Broker makes accounts (ADR-0007). */
  registration: Part<ClosedRegistration>;
  /** An account that signs in the way it did before the Broker, with an
   *  address and a password at the application's own form (ADR-0007). */
  existingAccounts: Part<ExistingAccount>;
  /** Using the application without an account (ADR-0006). */
  anonymousUse: Part<AnonymousUse>;
  /** Its mobile app, signing in in the split flow (ADR-0022). */
  mobile: Part<MobileSplitFlow>;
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
  // "Ibercivis" on the sign-in page, "Sign in with your Ibercivis account"
  // on the page that replaced the sign-up form. Neither page has another.
  ibercivisOffer: (page) => page.getByRole("link", { name: /Ibercivis/ }),
  profilePath: "/user-profile/",
  registration: { signUpPath: "/accounts/signup/" },
  existingAccounts: {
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

  anonymousUse: {
    async use(page) {
      // The task page asks for a photo to georeference once it loads. While one
      // is left, it opens the photo's details. When none is, it says so. A used
      // composition runs out (ADR-0020), so either answer counts. The notice
      // that the visitor takes part anonymously is in the details whether or
      // not they open: the server renders it only for a visitor without an
      // account.
      const anonymousNotice = page.getByText(
        "You're participating anonymously",
      );
      await page.goto(`${LOSTATNIGHT.base}/gettask`);
      await anonymousNotice
        .or(page.getByText("No more tasks available right now"))
        .filter({ visible: true })
        .waitFor();
      await anonymousNotice.waitFor({ state: "attached" });
    },
  },

  mobile: absent("LostAtNight has no mobile app"),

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
  ibercivisOffer: (page) =>
    page.getByRole("button", { name: "Sign in with your Ibercivis account" }),
  profilePath: "/profile",
  registration: { signUpPath: "/register" },
  // The profile shows a name and not the address, so the name is what tells
  // this account from another.
  existingAccounts: {
    email: setting("GEONITY_EXISTING_EMAIL", "ada@geonity.invalid"),
    password: setting("GEONITY_EXISTING_PASSWORD", "devpass12345"),
    shownAs: setting("GEONITY_EXISTING_SHOWN_AS", "Ada Monegros"),
  },

  anonymousUse: {
    async use(page) {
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
      await page.goto(`${GEONITY.base}/map/${shared.id}`);
      await page.getByText(shared.name).first().waitFor();
    },
  },

  // The Flutter app at its own scheme. Its API answers a sign-in with the
  // token the app sends as `Authorization: Token ...`, as for a password
  // sign-in, and nothing else.
  mobile: {
    client: {
      id: configured("GEONITY_CLIENT_ID"),
      name: "Geonity",
      secret: configured("GEONITY_CLIENT_SECRET"),
      redirectUri: "es.ibercivis.geonity:/oauth2redirect",
    },
    webCallback: `${configured("GEONITY_WEB_BASE_URL")}/auth/ibercivis/callback`,
    signIn: `${configured("GEONITY_API_BASE_URL")}/api/users/auth/ibercivis/`,
    async personIdentifier(answer) {
      const keys = Object.keys(answer);
      if (keys.length !== 1 || typeof answer.key !== "string") {
        throw new Error(
          `The API answered a sign-in with ${JSON.stringify(keys)}, not the ` +
            "token alone.",
        );
      }
      const url = `${configured("GEONITY_API_BASE_URL")}/api/users/authentication/user/`;
      const who = await fetch(url, {
        headers: { authorization: `Token ${answer.key}` },
        signal: AbortSignal.timeout(5_000),
      });
      if (!who.ok) {
        throw new Error(
          `The token the app stored does not authenticate: ${url} answered ` +
            `${who.status}.`,
        );
      }
      const account: unknown = await who.json();
      if (
        typeof account !== "object" ||
        account === null ||
        !("ibercivis_account_id" in account) ||
        typeof account.ibercivis_account_id !== "string"
      ) {
        throw new Error(
          `The account at ${url} carries no Person Identifier: it answered ` +
            `${JSON.stringify(account)}.`,
        );
      }
      return account.ibercivis_account_id;
    },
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

/** The applications the Conformance Suite checks in the composition, one run
 *  each (ADR-0029). One of each shape a Brokered App's sign-in takes
 *  (ADR-0030). */
export const CANDIDATES: readonly BrokeredApp[] = [LOSTATNIGHT, GEONITY];
