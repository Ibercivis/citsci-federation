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
import { brokeredAppClients } from "./realm.ts";

/**
 * Signing out of a Brokered App ends the Person's Broker session too
 * (ADR-0025, half 1). The application sends the Person to the Broker's
 * `end_session_endpoint` with the ID token it kept as `id_token_hint`, and the
 * Broker sends them back to the application's base URL without asking
 * "Do you want to log out?".
 *
 * Every Brokered App the base declares is walked, so an application added to
 * the realm is covered without touching this file.
 *
 * Two cases below are measurements the application tickets depend on, held
 * here so an upgrade of Keycloak that changes either answer fails a case:
 * whether an expired hint still skips the question, and what a hint from
 * another of the Person's Broker sessions does.
 */

/** Each Brokered App's client, as the application driving its sign-in, and
 *  the base URL its sign-out returns to. A trailing `*` in a redirect URI is a
 *  pattern, so any path under it will do as the callback. */
const EVERY_BROKERED_APP: ReadonlyArray<[string, Client, string]> =
  brokeredAppClients().map((declared) => [
    declared.name,
    {
      id: declared.clientId,
      name: declared.name,
      ...(declared.secret === undefined ? {} : { secret: declared.secret }),
      redirectUri: (declared.redirectUris[0] ?? "").replace(/\*$/, "callback"),
    },
    declared.baseUrl,
  ]);

/** An address no Brokered App is served at. */
const ELSEWHERE = "https://elsewhere.example/";

/** Sends this browser to the end-session endpoint, as a Brokered App's
 *  sign-out does, and returns the Broker's first answer unfollowed. */
async function signOut(
  browser: Browser,
  params: Record<string, string>,
): Promise<Response> {
  const { end_session_endpoint } = await fetchDiscovery();
  return browser.get(
    `${end_session_endpoint}?${new URLSearchParams(params).toString()}`,
  );
}

/** Where a sign-out sent the Person, or what the Broker said instead. */
async function readAnswer(response: Response): Promise<string> {
  const location = response.headers.get("location");
  if (location) return `${response.status} to ${location}`;
  return `${response.status}: ${readableTextOf(await response.text())}`;
}

/**
 * Whether this browser still holds a Broker session, asked the way an
 * application would ask without showing the Person anything: an authorization
 * request with `prompt=none`, which answers with a code only when it does.
 */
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

/** Where the expiring client's sign-out returns to. */
const EXPIRING_HOME = new URL(EXPIRING_CLIENT.redirectUri).origin;

/** Signs the demo Identity in through this client in this browser, and
 *  returns the ID token the application keeps for its sign-out. */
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
 * Measurement 1 of issue #354. A Person signs out long after their ID token's
 * lifespan has passed, so an expired hint is the ordinary case. Keycloak
 * verifies the hint's signature and type and never its expiry
 * (`LogoutEndpoint.logout`, `TokenManager.verifyIDTokenSignature`). Had it
 * asked here, ADR-0025's half 1 would not hold.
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
 * Measurement 2 of issue #354. Geonity, OpenRed and CitSciSort hold one
 * credential per Person, so the ID token they keep is the latest sign-in's,
 * possibly the phone's rather than this browser's. Keycloak compares the
 * hint's `sid` with the session this browser's cookie names
 * (`LogoutEndpoint.logout`) and asks when they differ. Either way the session
 * it ends is the hint's, and this browser's cookie goes with it
 * (`LogoutEndpoint.doBrowserLogout`): signing out here with the phone's ID
 * token signs the phone's browser out of the Broker too.
 */
describe("signing out with an ID token from another of the Person's Broker sessions", () => {
  const first = EVERY_BROKERED_APP[0];
  if (!first) throw new Error("The base declares no Brokered App.");
  const [, client, home] = first;

  /** Two browsers signed in as one Person, each holding its own Broker
   *  session, and the ID token each sign-in returned. */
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
