/**
 * The Conformance Suite's mobile part: a mobile Brokered App signing a Person
 * in, in the split flow ADR-0007 describes and ADR-0022 registers a callback
 * for. The app gets the authorization code in the system browser and its API
 * redeems it.
 *
 * The suite has no app to drive — these are Flutter apps, and a Dart build
 * needs a device — so it acts as the app's browser half itself, with the
 * parameters those apps send, and hands what comes back to the API exactly as
 * the app does. What it leaves unexercised is therefore the Dart and nothing
 * else.
 *
 * It never redeems the code. That is the claim: the secret is the API's, so an
 * app that held one would not need this shape at all.
 *
 * **Each run signs in as a Person nobody has met before** (ADR-0020: these
 * checks hold on a composition somebody has already used). The API refuses
 * the app's code while it holds an account at the same address that is not
 * linked to this Person, so a case that reached for the realm's `demo`
 * Identity passed once and then failed with the address already taken, which
 * is `issue #337`. A Person it has linked signs in again, and the second case
 * counts on that. Registering a Person costs one mail and makes the case
 * independent of every earlier run.
 */

import { beforeAll, expect, it } from "vitest";
import {
  ACCEPTS_THE_TERMS,
  Browser,
  attempt,
  createPkce,
  follow,
  formsOn,
  termsFormOn,
} from "../brokered-app.ts";
import { PERSON_IDENTIFIER, fetchDiscovery } from "../broker.ts";
import { CONFIDENTIAL_CLIENT, type Client } from "../clients.ts";
import { aPersonWithACredential } from "../registering.ts";
import { requireAnswering } from "./composition.ts";

/** What the suite needs from a candidate with a mobile app. Each API redeems
 *  the code with a module of its own (ADR-0021), so this names where that API
 *  listens and how it answers, and the contract the cases hold is the same
 *  for every one. */
export interface MobileSplitFlow {
  /** The client the app starts the flow with: the application's
   *  registration, at the mobile callback beside the web one (ADR-0022). The
   *  secret is named only so the refusals below can try to use it, the way an
   *  interceptor on the device's URL bus could not. */
  client: Client;
  /** The web app's callback, the other address the API serves. */
  webCallback: string;
  /** Where the app posts the code, the verifier and the callback it used. */
  signIn: string;
  /** The Person Identifier on the account the API signed in, read the way the
   *  app goes on to use the API's answer to a sign-in. */
  personIdentifier(answer: Record<string, unknown>): Promise<string>;
}

/** What the API's answer must not carry: ADR-0007 keeps the Broker's tokens
 *  off the phone. */
const BROKER_TOKENS = ["id_token", "access_token", "refresh_token"];

interface Authorized {
  code: string;
  verifier: string;
}

interface Answered {
  status: number;
  body: Record<string, unknown>;
}

/** Registers the part's cases, inside the `describe` that names it. */
export function mobileSplitFlow(mobile: MobileSplitFlow): void {
  const { client, signIn, webCallback } = mobile;
  /** A path under the app's scheme that neither the Broker nor the API
   *  serves. */
  const unregisteredCallback = `${new URL(client.redirectUri).protocol}/somebody-elses-callback`;

  /** The Person every case below signs in as, registered once per run. */
  let person: { address: string; password: string };

  beforeAll(async () => {
    // Fails rather than skips when the composition is not up, because a skip
    // is a green run that checked nothing (ADR-0020).
    await requireAnswering([
      new URL(signIn).origin,
      new URL(webCallback).origin,
    ]);
    await requireTheSignIn();
    // Registered through the web client, which is the one whose sign-in page
    // offers registration. The Person belongs to the realm, so every mobile
    // client signs the same one in.
    person = await aPersonWithACredential(CONFIDENTIAL_CLIENT);
  });

  async function requireTheSignIn(): Promise<void> {
    const probe = await fetch(signIn, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
      signal: AbortSignal.timeout(5_000),
    });
    // A refusal of an empty body is the endpoint answering. A 404 is a
    // deployment with no Ibercivis account configured, which is a composition
    // these cases cannot be driven against.
    if (probe.status !== 400) {
      throw new Error(
        `${signIn} answered ${probe.status} to an empty body, not 400: this ` +
          "deployment has no Ibercivis account configured.",
      );
    }
  }

  /**
   * The app's half: starts the code flow in the system browser and comes back
   * with the code and the verifier, unredeemed.
   *
   * The parameters are the ones `flutter_appauth` sends — PKCE S256, `openid`
   * and `email`, and no `nonce`, which ADR-0016 asks of no client here.
   */
  async function authorizeAsTheApp(): Promise<Authorized> {
    const browser = new Browser();
    const { verifier, challenge, method } = createPkce("S256");
    const { authorization_endpoint } = await fetchDiscovery();
    const query = new URLSearchParams({
      client_id: client.id,
      redirect_uri: client.redirectUri,
      response_type: "code",
      scope: "openid email",
      code_challenge: challenge,
      code_challenge_method: method,
    });
    let response = await browser.get(
      `${authorization_endpoint}?${query.toString()}`,
    );

    // Signing in, accepting the sign-in service's terms if this Person has not
    // accepted them yet, and consenting if they have not consented to this
    // application before: the Broker remembers both, so each page is there or
    // not depending on what earlier runs left behind.
    for (let question = 0; question < 4; question += 1) {
      const landing = await follow(browser, response, client);
      if (landing.at === "the application") {
        const code = new URL(landing.location).searchParams.get("code");
        if (!code) {
          throw new Error(
            `The app's own scheme was reached without a code: ${landing.location}`,
          );
        }
        return { code, verifier };
      }
      const signInForm = formsOn(landing.page).find(
        (form) => "username" in form.fields && "password" in form.fields,
      );
      const terms = termsFormOn(landing.page);
      const consent = formsOn(landing.page).find(
        (form) => "accept" in form.controls,
      );
      if (signInForm) {
        response = await browser.postForm(signInForm.action, {
          ...signInForm.fields,
          username: person.address,
          password: person.password,
          login: signInForm.controls.login ?? "",
        });
      } else if (terms) {
        response = await browser.postForm(terms.action, {
          ...terms.fields,
          [ACCEPTS_THE_TERMS]: "",
        });
      } else if (consent) {
        response = await browser.postForm(consent.action, {
          ...consent.fields,
          accept: consent.controls.accept ?? "",
        });
      } else {
        throw new Error(
          `The Broker asked something else at ${landing.page.url}`,
        );
      }
    }
    throw new Error(
      "The dialogue asked more questions than this app can answer.",
    );
  }

  /** Posts to the API the way the app does: JSON, and no credential of its
   *  own — the code is what it has. */
  async function postToTheApi(
    payload: Record<string, unknown>,
  ): Promise<Answered> {
    const response = await fetch(signIn, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    // Read as text first: an error page or an empty body would otherwise fail
    // as a SyntaxError that hides the status it came with.
    const text = await response.text();
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      body = undefined;
    }
    if (typeof body !== "object" || body === null || Array.isArray(body)) {
      throw new Error(
        `${signIn} answered ${response.status} with no JSON object: ` +
          JSON.stringify(text.slice(0, 200)),
      );
    }
    return { status: response.status, body: body as Record<string, unknown> };
  }

  it("turns the app's code into the API's own sign-in, holding none of the Broker's tokens", async () => {
    const { code, verifier } = await authorizeAsTheApp();

    const signedIn = await postToTheApi({
      code,
      code_verifier: verifier,
      redirect_uri: client.redirectUri,
    });
    expect(
      signedIn.status,
      `the API refused a sign-in that should have worked: ${JSON.stringify(signedIn.body)}`,
    ).toBe(200);
    // What the app stores is the API's own credential, as for a password
    // sign-in. A Broker token in this answer would be the phone holding what
    // ADR-0007 keeps off it.
    for (const token of BROKER_TOKENS) {
      expect(Object.keys(signedIn.body), "the API's answer").not.toContain(
        token,
      );
    }

    // The account the API holds for them, which is the application's record
    // of the Person rather than the Person.
    expect(
      await mobile.personIdentifier(signedIn.body),
      "the Person Identifier the Broker minted, on the account",
    ).toMatch(PERSON_IDENTIFIER);

    // Spent: the code bought one sign-in and buys no second one, so a code
    // read off the device's URL bus after the app has used it is worth
    // nothing.
    const replayed = await postToTheApi({
      code,
      code_verifier: verifier,
      redirect_uri: client.redirectUri,
    });
    expect(replayed.status, "a replayed code is refused").toBe(400);
  });

  // Which side refused a code is read off what the code is worth afterwards,
  // not off the error's wording, which is each API's own: the API turning a
  // callback away redeems nothing, and the Broker refusing a code spends it.

  it("refuses a code that names a callback the API does not serve, and leaves the code unspent", async () => {
    const { code, verifier } = await authorizeAsTheApp();
    const refused = await postToTheApi({
      code,
      code_verifier: verifier,
      redirect_uri: unregisteredCallback,
    });
    expect(refused.status).toBe(400);

    const signedIn = await postToTheApi({
      code,
      code_verifier: verifier,
      redirect_uri: client.redirectUri,
    });
    expect(
      signedIn.status,
      "the same code at the app's own callback, after the API turned it away: " +
        JSON.stringify(signedIn.body),
    ).toBe(200);
  });

  it("serves its web callback too, and leaves the refusal of the app's code there to the Broker", async () => {
    // The list is a list, not a refusal of everything but one address. The
    // code gets as far as the Broker, which refuses it because it was issued
    // to the app.
    const { code, verifier } = await authorizeAsTheApp();
    const listed = await postToTheApi({
      code,
      code_verifier: verifier,
      redirect_uri: webCallback,
    });
    expect(listed.status).toBe(400);

    const spent = await postToTheApi({
      code,
      code_verifier: verifier,
      redirect_uri: client.redirectUri,
    });
    expect(
      spent.status,
      "the same code at the app's own callback, after the Broker refused it",
    ).toBe(400);
  });

  it("gets no code at all without PKCE S256, or at another callback", async () => {
    // Not the app's doing and not something it could weaken: the Broker holds
    // the client to it. ADR-0022 rests on this -- a code caught by another
    // application on the device is worth nothing without the verifier, and
    // `plain` would put the verifier in the request that was intercepted.
    for (const [sent, pkce] of [
      ["none", null],
      ["plain", createPkce("plain")],
    ] as const) {
      const refused = await attempt(client, { pkce, nonce: null });
      expect(refused.outcome, `PKCE ${sent} was accepted`).toBe(
        "refused-at-authorization",
      );
    }

    const elsewhere = await attempt(
      { ...client, redirectUri: unregisteredCallback },
      { nonce: null },
    );
    expect(elsewhere.outcome, "an unregistered scheme path was accepted").toBe(
      "refused-at-authorization",
    );
  });
}
