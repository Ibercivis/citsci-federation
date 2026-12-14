/**
 * Geonity's descriptor, written against `#conformance-suite` alone, as
 * LostAtNight's is. It reads the labels a Person reads, in English.
 */

import { type BrokeredApp, configured, setting } from "#conformance-suite";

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

export default GEONITY;
