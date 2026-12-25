import { describe, expect, it } from "vitest";
import { ISSUER } from "./broker.ts";
import { ACCOUNT_CONSOLE } from "./clients.ts";
import {
  Browser,
  createPkce,
  follow,
  linksOn,
  marksOn,
  type Page,
  requestAuthorization,
} from "./brokered-app.ts";
import { declaredSource } from "./realm.ts";

/**
 * The Broker's half of the launch sources: the button, and the request it
 * sends. What happens at Google or GitHub needs real accounts, so it is walked
 * by hand (`docs/trying-it-by-hand.md`). Why a credential nobody set imports as
 * `not-configured`: `docs/broker/identity-sources.md`, "Their credentials are".
 */

/**
 * `mark` is written here, not read off the realm. The theme picks the file by
 * provider id, so a case that read the id would pass with another source's
 * mark on this button.
 */
const LAUNCH_SOURCES = [
  {
    alias: "google",
    authorize: "https://accounts.google.com/o/oauth2/v2/auth",
    scope: "openid email",
    mark: "google",
    /** `null` where the Broker sends no challenge:
     *  `docs/broker/identity-sources.md`, "PKCE on Google, not on GitHub". */
    pkceMethod: "S256",
  },
  {
    alias: "github",
    authorize: "https://github.com/login/oauth/authorize",
    scope: "user:email",
    mark: "github",
    pkceMethod: null,
  },
];

/** From the Account Console, which every realm has, so these cases hold on a
 *  `production` Broker too. */
async function signInPage(): Promise<{ browser: Browser; page: Page }> {
  const browser = new Browser();
  const { challenge } = createPkce("S256");
  const landing = await follow(
    browser,
    await requestAuthorization(browser, ACCOUNT_CONSOLE, {
      nonce: "launch-sources",
      code_challenge: challenge,
      code_challenge_method: "S256",
    }),
    ACCOUNT_CONSOLE,
  );
  if (landing.at !== "a page") {
    throw new Error(
      "The Account Console was sent back without a sign-in page.",
    );
  }
  return { browser, page: landing.page };
}

async function requestSentTo(name: string): Promise<URL> {
  const { browser, page } = await signInPage();
  const button = linksOn(page).find((link) => link.text.includes(name));
  if (!button) throw new Error(`The sign-in page offers no ${name}.`);
  const pressed = await browser.get(button.href);
  const location = pressed.headers.get("location");
  if (!location) {
    throw new Error(
      `Pressing ${name} answered ${pressed.status}, no redirect.`,
    );
  }
  return new URL(location);
}

describe.each(LAUNCH_SOURCES)(
  "the $alias button",
  ({ alias, authorize, scope, pkceMethod, mark }) => {
    const { name } = declaredSource(alias);

    it("sends the Person to the source's own authorization page", async () => {
      const request = await requestSentTo(name);

      expect(`${request.origin}${request.pathname}`).toBe(authorize);
      expect(request.searchParams.get("response_type")).toBe("code");
      expect(request.searchParams.get("state")).toBeTruthy();
    });

    it("asks to be sent back to the Broker, and for the address alone", async () => {
      const request = await requestSentTo(name);

      expect(request.searchParams.get("redirect_uri")).toBe(
        `${ISSUER}/broker/${alias}/endpoint`,
      );
      expect(request.searchParams.get("scope")).toBe(scope);
    });

    it("sends the PKCE challenge this source accepts, and none where it accepts none", async () => {
      const request = await requestSentTo(name);

      expect(request.searchParams.get("code_challenge_method")).toBe(
        pkceMethod,
      );
      expect(
        Boolean(request.searchParams.get("code_challenge")),
        "a challenge is sent exactly when a method is",
      ).toBe(Boolean(pkceMethod));
    });

    it("draws the source's own mark, never the theme's generic one", async () => {
      const { page } = await signInPage();
      const { drawn } = marksOn(page, alias);

      expect(drawn).toContain(`img/social/${mark}.svg`);
      expect(drawn).not.toContain("img/social/default");
    });

    it("offers no mark for a dark page, which the theme does not have", async () => {
      const { page } = await signInPage();
      const { offered } = marksOn(page, alias);

      // `keycloak.v2` offers GitHub a white mark when the system prefers
      // dark. The ibercivis theme stays light, so that mark would be white
      // on a white button.
      expect(offered["(prefers-color-scheme: dark)"]).toBeUndefined();
    });

    it("names a client id, never the placeholder's literal text", async () => {
      const request = await requestSentTo(name);
      const clientId = request.searchParams.get("client_id") ?? "";

      expect(clientId).not.toBe("");
      expect(clientId).not.toContain("${");
    });
  },
);
