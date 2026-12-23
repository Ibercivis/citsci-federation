import { describe, expect, it } from "vitest";
import { fetchDiscovery } from "./broker.ts";
import {
  Browser,
  type Page,
  authenticate,
  createPkce,
  follow,
  formsOn,
  readableTextOf,
  requestAuthorization,
} from "./brokered-app.ts";
import { type Client, EXPIRING_CLIENT } from "./clients.ts";
import { brokeredAppsAsClients } from "./realm.ts";

/**
 * What a sign-out sends and gets back: `docs/agents/brokered-app-integration.md`,
 * "What a sign-out does at every application". The last two `describe` blocks
 * hold Keycloak answers that the applications build on, so an upgrade that
 * changes either one fails a case.
 */

const EVERY_BROKERED_APP: ReadonlyArray<[string, Client, string]> =
  brokeredAppsAsClients().map(({ name, client, home }) => [name, client, home]);

const ELSEWHERE = "https://elsewhere.example/";

/** The Broker's first answer to a sign-out, unfollowed. */
async function signOut(
  browser: Browser,
  params: Record<string, string>,
): Promise<Response> {
  const { end_session_endpoint } = await fetchDiscovery();
  return browser.get(
    `${end_session_endpoint}?${new URLSearchParams(params).toString()}`,
  );
}

async function readAnswer(response: Response): Promise<string> {
  const location = response.headers.get("location");
  if (location) return `${response.status} to ${location}`;
  return `${response.status}: ${readableTextOf(await response.text())}`;
}

/** `prompt=none` shows the Person nothing, and answers with a code only when
 *  the browser holds a Broker session. */
async function holdsBrokerSession(
  browser: Browser,
  client: Client,
): Promise<boolean> {
  const { challenge } = createPkce("S256");
  const landing = await follow(
    browser,
    await requestAuthorization(browser, client, {
      prompt: "none",
      // The realm asks every public client for one.
      nonce: "holds-broker-session",
      code_challenge: challenge,
      code_challenge_method: "S256",
    }),
    client,
  );
  if (landing.at !== "the application") {
    throw new Error(
      `prompt=none showed the Person a page: ${readableTextOf(landing.page.html)}`,
    );
  }
  const answer = new URL(landing.location).searchParams;
  if (answer.has("code")) return true;
  if (answer.get("error") === "login_required") return false;
  throw new Error(`prompt=none answered ${landing.location}`);
}

/** The one question on a page: the Broker's "Do you want to log out?". */
function questionOn(page: Page) {
  return formsOn(page).filter((form) => Object.keys(form.controls).length > 0);
}

const EXPIRING_HOME = new URL(EXPIRING_CLIENT.redirectUri).origin;

async function signIn(browser: Browser, client: Client): Promise<string> {
  return (await authenticate(client, { browser })).idToken;
}

describe.each(EVERY_BROKERED_APP)(
  "signing out of %s",
  (_name, client, home) => {
    it("ends the Broker session and returns to its base URL without asking", async () => {
      const browser = new Browser();
      const idToken = await signIn(browser, client);

      const response = await signOut(browser, {
        id_token_hint: idToken,
        post_logout_redirect_uri: home,
      });

      expect(await readAnswer(response)).toBe(`302 to ${home}`);
      expect(await holdsBrokerSession(browser, client)).toBe(false);
    });

    it.each([
      ["an address outside the application", ELSEWHERE],
      ["its own callback, an error page without a code", client.redirectUri],
    ])("refuses to return to %s", async (_what, address) => {
      const browser = new Browser();
      const idToken = await signIn(browser, client);

      const response = await signOut(browser, {
        id_token_hint: idToken,
        post_logout_redirect_uri: address,
      });

      expect(response.status, await readAnswer(response)).toBe(400);
    });
  },
);

/**
 * Issue #354, measurement 1. A Person signs out long after the ID token
 * expired. Keycloak checks the hint's signature and type, never its expiry
 * (`LogoutEndpoint.logout`, `TokenManager.verifyIDTokenSignature`).
 */
describe("signing out with an ID token that has expired", () => {
  it("still ends the Broker session without asking", async () => {
    const browser = new Browser();
    const { claims, idToken } = await authenticate(EXPIRING_CLIENT, {
      browser,
    });
    const expiry = Number(claims.exp) * 1000;
    await new Promise((resolve) =>
      setTimeout(resolve, Math.max(0, expiry - Date.now()) + 1_000),
    );
    expect(Date.now()).toBeGreaterThan(expiry);

    const response = await signOut(browser, {
      id_token_hint: idToken,
      post_logout_redirect_uri: EXPIRING_HOME,
    });

    expect(await readAnswer(response)).toBe(`302 to ${EXPIRING_HOME}`);
    expect(await holdsBrokerSession(browser, EXPIRING_CLIENT)).toBe(false);
  });
});

/**
 * Issue #354, measurement 2. Which application sends another session's hint:
 * ADR-0025, "A web sign-out leaves the Person's phone signed in". Keycloak asks
 * when the hint's `sid` is not the session of this browser's cookie
 * (`LogoutEndpoint.logout`). Either way it ends the hint's session, and this
 * browser's cookie goes with it (`LogoutEndpoint.doBrowserLogout`).
 */
describe("signing out with an ID token from another of the Person's Broker sessions", () => {
  const first = EVERY_BROKERED_APP[0];
  if (!first) throw new Error("The base declares no Brokered App.");
  const [, client, home] = first;

  async function twoSessions() {
    const here = new Browser();
    const there = new Browser();
    const hereToken = await signIn(here, client);
    const thereToken = await signIn(there, client);
    return { here, there, hereToken, thereToken };
  }

  it("asks the Person, where this browser holds a session", async () => {
    const { here, thereToken } = await twoSessions();

    const response = await signOut(here, {
      id_token_hint: thereToken,
      post_logout_redirect_uri: home,
    });

    expect(response.status, await readAnswer(response.clone())).toBe(200);
    const page: Page = { url: response.url, html: await response.text() };
    expect(
      questionOn(page),
      `No question to answer on: ${readableTextOf(page.html)}`,
    ).toHaveLength(1);
  });

  it("ends both sessions once the Person confirms", async () => {
    const { here, there, thereToken } = await twoSessions();
    const response = await signOut(here, {
      id_token_hint: thereToken,
      post_logout_redirect_uri: home,
    });
    const page: Page = { url: response.url, html: await response.text() };
    const [form] = questionOn(page);
    if (!form) throw new Error(`No question on: ${readableTextOf(page.html)}`);
    const [control, value] = Object.entries(form.controls)[0] ?? [];

    const confirmed = await here.postForm(form.action, {
      ...form.fields,
      [control ?? ""]: value ?? "",
    });

    expect(await readAnswer(confirmed)).toBe(`302 to ${home}`);
    expect(await holdsBrokerSession(here, client)).toBe(false);
    expect(await holdsBrokerSession(there, client)).toBe(false);
  });

  it("ends the other session without asking, where this browser holds none", async () => {
    const { here, there, hereToken, thereToken } = await twoSessions();
    // This browser's own session ended first, as a Broker session left idle
    // past its lifespan does.
    await signOut(here, {
      id_token_hint: hereToken,
      post_logout_redirect_uri: home,
    });
    expect(await holdsBrokerSession(here, client)).toBe(false);

    const response = await signOut(here, {
      id_token_hint: thereToken,
      post_logout_redirect_uri: home,
    });

    expect(await readAnswer(response)).toBe(`302 to ${home}`);
    expect(await holdsBrokerSession(there, client)).toBe(false);
  });
});
