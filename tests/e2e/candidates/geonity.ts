import {
  type BrokeredApp,
  type ExistingAccount,
  type Trying,
  type WayIn,
  configured,
  setting,
} from "#conformance-suite";

/** `shownAs` is the name, because the profile shows the address only with the
 *  switch closed. */
const ADA: ExistingAccount = {
  email: setting("GEONITY_EXISTING_EMAIL", "ada@geonity.invalid"),
  password: setting("GEONITY_EXISTING_PASSWORD", "devpass12345"),
  shownAs: setting("GEONITY_EXISTING_SHOWN_AS", "Ada Monegros"),
};

const CODE = /"code":\s*"ibercivis_account_only"/;

/** The refusal of registration and of password reset has no code
 *  (`users/ibercivis_account_only.py` in `citsci-api` says why). A validation
 *  error does not name the Ibercivis account. */
const NOTICE = /"detail":\s*"[^"]*Ibercivis/;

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

const atHome = (url: URL): boolean => url.pathname === "/";

export const GEONITY: BrokeredApp = {
  name: "Geonity",
  base: configured("GEONITY_WEB_BASE_URL"),

  signInPath: "/login",
  ibercivisOffer: (page) =>
    page.getByRole("button", { name: "Sign in with your Ibercivis account" }),
  profilePath: "/profile",
  // Skipped: the composition runs Geonity closed (`compose.apps.yaml` says why).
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
    ownProviders: {
      Google: toTheApi("/api/users/auth/google/", CODE, () => ({
        access_token: "not-a-google-token",
      })),
    },
  },

  anonymousUse: {
    async use(page) {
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
    // The callback page can ask two things before it goes home, in this order:
    // to link an account from before the Broker (ADR-0027), and to accept the
    // terms of Geonity.
    const terms = page.getByRole("button", { name: "Accept and continue" });
    const link = page.getByRole("button", { name: "Link my account" });
    await Promise.race([
      link.waitFor(),
      terms.waitFor(),
      page.waitForURL(atHome),
    ]);
    if (await link.isVisible()) {
      await link.click();
      // The offer stays on the page, under the terms.
      await Promise.race([terms.waitFor(), page.waitForURL(atHome)]);
    }
    if (await terms.isVisible()) {
      for (const box of await page.getByRole("checkbox").all()) {
        await box.check();
      }
      await terms.click();
      await page.waitForURL(atHome);
    }
  },

  async personIdentifier(page) {
    await page.goto(`${this.base}${this.profilePath}`);
    return (await page.getByLabel("Ibercivis account").innerText()).trim();
  },

  async pressSignOut(page) {
    // The only name of the user menu is the Person's initials, so it is found by
    // its place, after the language menu. It appears once the app knows who is
    // signed in, and `nth(1)` waits for it.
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
