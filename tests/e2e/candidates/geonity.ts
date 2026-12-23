/**
 * Geonity's descriptor, written as LostAtNight's is.
 */

import {
  type BrokeredApp,
  type ExistingAccount,
  type Trying,
  type WayIn,
  configured,
  setting,
} from "#conformance-suite";

/** An account that Geonity's seed command makes. The profile shows a name
 *  and not the address, so the name is what tells this account from
 *  another. */
const ADA: ExistingAccount = {
  email: setting("GEONITY_EXISTING_EMAIL", "ada@geonity.invalid"),
  password: setting("GEONITY_EXISTING_PASSWORD", "devpass12345"),
  shownAs: setting("GEONITY_EXISTING_SHOWN_AS", "Ada Monegros"),
};

/** How Geonity's switch refuses most routes: a 403 with its own code. */
const CODE = /"code":\s*"ibercivis_account_only"/;

/** How Geonity's switch refuses registration and password reset: a 400
 *  whose notice sends the user to the Ibercivis account, in any language.
 *  Its mobile app shows that notice, and the app can show no code. A
 *  validation error names no Ibercivis account. */
const NOTICE = /"detail":\s*"[^"]*Ibercivis/;

/** A request to Geonity's API, as its web app and its mobile app send one:
 *  JSON, and no session or token. */
function toTheApi(
  path: string,
  refusal: RegExp,
  body: (trying: Trying) => Record<string, string>,
): WayIn {
  return {
    refusal,
    attempt: (trying) =>
      fetch(`${configured("GEONITY_API_BASE_URL")}${path}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body(trying)),
        signal: AbortSignal.timeout(5_000),
      }),
  };
}

/** Geonity's home page, where its callback page ends a sign-in. */
const atHome = (url: URL): boolean => url.pathname === "/";

/** Geonity: a React single-page app over a Django API. Its sign-in and its
 *  registration page exist only once JavaScript has run. */
export const GEONITY: BrokeredApp = {
  name: "Geonity",
  base: configured("GEONITY_WEB_BASE_URL"),

  signInPath: "/login",
  ibercivisOffer: (page) =>
    page.getByRole("button", { name: "Sign in with your Ibercivis account" }),
  profilePath: "/profile",
  // Skipped: the composition runs Geonity closed. An open run would fail the
  // crossing, because Geonity hides its Ibercivis button while it is open.
  existingAccounts: { ...ADA, registration: { signUpPath: "/register" } },
  closedState: {
    account: ADA,
    registration: {
      signUpPath: "/register",
      ...toTheApi("/api/users/registration/", NOTICE, ({ newAddress }) => ({
        email: newAddress,
        password1: "a-long-enough-password",
        password2: "a-long-enough-password",
      })),
    },
    passwordSignIn: toTheApi(
      "/api/users/authentication/login/",
      CODE,
      ({ account }) => ({ email: account.email, password: account.password }),
    ),
    passwordReset: toTheApi(
      "/api/users/authentication/password/reset/",
      NOTICE,
      ({ account }) => ({ email: account.email }),
    ),
    // No Google token can be made here, so Geonity refuses this request with
    // its switch open too. With it closed, the switch refuses it first.
    ownProviders: {
      Google: toTheApi("/api/users/auth/google/", CODE, () => ({
        access_token: "not-a-google-token",
      })),
    },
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
    // The callback page redeems the code through the API, then goes home.
    // Before that it may ask one of two things, which are Geonity's and not a
    // sign-in. An account it has just created accepts its terms. An arrival
    // at the address of an account from before the Broker, with the switch
    // closed, accepts the offer to link that account (ADR-0018).
    const terms = page.getByRole("button", { name: "Accept and continue" });
    const link = page.getByRole("button", { name: "Link my account" });
    for (let step = 0; step < 3; step += 1) {
      const next = await Promise.race([
        terms.waitFor().then(() => "terms" as const),
        link.waitFor().then(() => "link" as const),
        page.waitForURL(atHome).then(() => "home" as const),
      ]);
      if (next === "home") return;
      if (next === "terms") {
        for (const box of await page.getByRole("checkbox").all()) {
          await box.check();
        }
        await terms.click();
      } else {
        await link.click();
      }
      // The button is gone once its step is done, and the next wait must not
      // find it again.
      await (next === "terms" ? terms : link).waitFor({ state: "detached" });
    }
    throw new Error(
      `Geonity asked more than its terms and the link, at ${page.url()}.`,
    );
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
