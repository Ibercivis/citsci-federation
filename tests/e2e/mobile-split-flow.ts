/**
 * The Conformance Suite's mobile part: the split flow at a custom
 * scheme (ADR-0022). A Dart build needs a device, so the suite acts as
 * the app's browser half and hands the code to the API. The app's own Dart
 * code is not tested.
 *
 * Each run registers a new Person. The API refuses a Person whose address
 * belongs to an account that is not linked to them, and an earlier run can
 * leave such an account at the `demo` Identity's address (issue #337).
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

/** Each API redeems the code in a module of its own
 *  (`docs/agents/brokered-app-integration.md`, "No shared library for the
 *  sign-in"). */
export interface MobileSplitFlow {
  /** The web application's client, at the mobile callback (ADR-0022). Its
   *  secret is here so that the refusals below can try to use it. */
  client: Client;
  webCallback: string;
  /** Where the app posts the code, the verifier and the callback. */
  signIn: string;
  /** Only for an API that asks a first arrival before it makes the account:
   *  sends the acceptance that the app sends when the Person accepts. `offer`
   *  is the body of the API's 202. */
  accept?(offer: Record<string, unknown>): Promise<Response>;
  /** Read from the account the API signed in, through the API's answer. */
  personIdentifier(answer: Record<string, unknown>): Promise<string>;
}

/** ADR-0022 keeps these off the phone. */
const BROKER_TOKENS = ["id_token", "access_token", "refresh_token"];

interface Authorized {
  code: string;
  verifier: string;
}

interface Answered {
  status: number;
  body: Record<string, unknown>;
}

function expectNoBrokerToken(body: Record<string, unknown>): void {
  expect(
    Object.keys(body).filter((key) => BROKER_TOKENS.includes(key)),
    "the Broker's tokens in the API's answer",
  ).toEqual([]);
}

async function read(response: Response): Promise<Answered> {
  // Text first: the SyntaxError of an error page would hide its status.
  const text = await response.text();
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    body = undefined;
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    throw new Error(
      `${response.url} answered ${response.status} with no JSON object: ` +
        JSON.stringify(text.slice(0, 200)),
    );
  }
  return { status: response.status, body: body as Record<string, unknown> };
}

export function mobileSplitFlow(mobile: MobileSplitFlow): void {
  const { client, signIn, webCallback } = mobile;
  const unregisteredCallback = `${new URL(client.redirectUri).protocol}/somebody-elses-callback`;

  let person: { address: string; password: string };

  beforeAll(async () => {
    await requireAnswering([
      new URL(signIn).origin,
      new URL(webCallback).origin,
    ]);
    await requireTheSignIn();
    // Through the web client, whose sign-in page offers registration. The
    // Person belongs to the realm, so the mobile client can sign them in.
    person = await aPersonWithACredential(CONFIDENTIAL_CLIENT);
  });

  async function requireTheSignIn(): Promise<void> {
    const probe = await fetch(signIn, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
      signal: AbortSignal.timeout(5_000),
    });
    // The endpoint refuses an empty body with 400. Without an Ibercivis account
    // configured, it answers 404.
    if (probe.status !== 400) {
      throw new Error(
        `${signIn} answered ${probe.status} to an empty body, not 400: this ` +
          "deployment has no Ibercivis account configured.",
      );
    }
  }

  /** Returns the code unredeemed: only the API has the secret. The app also
   *  sends a `nonce`. This request has none, because the Broker must not
   *  require one of a confidential client (ADR-0016). */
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

    // The Broker remembers the terms and the consent, so earlier sign-ins
    // decide which pages come.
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

  async function postToTheApi(
    payload: Record<string, unknown>,
  ): Promise<Answered> {
    return read(
      await fetch(signIn, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      }),
    );
  }

  /** Accepts what the API asks, if the descriptor says how. */
  async function signInAsTheApp({
    code,
    verifier,
  }: Authorized): Promise<Answered> {
    const answered = await postToTheApi({
      code,
      code_verifier: verifier,
      redirect_uri: client.redirectUri,
    });
    if (answered.status !== 202 || !mobile.accept) return answered;
    expectNoBrokerToken(answered.body);
    return read(await mobile.accept(answered.body));
  }

  it("turns the app's code into the API's own sign-in, holding none of the Broker's tokens", async () => {
    const { code, verifier } = await authorizeAsTheApp();

    const signedIn = await signInAsTheApp({ code, verifier });
    expect(
      signedIn.status,
      `the API refused a sign-in that should have worked: ${JSON.stringify(signedIn.body)}`,
    ).toBe(200);
    expectNoBrokerToken(signedIn.body);

    expect(
      await mobile.personIdentifier(signedIn.body),
      "the Person Identifier the Broker minted, on the account",
    ).toMatch(PERSON_IDENTIFIER);

    const replayed = await postToTheApi({
      code,
      code_verifier: verifier,
      redirect_uri: client.redirectUri,
    });
    expect(replayed.status, "a replayed code is refused").toBe(400);
  });

  // The wording of an error is each API's own, so these cases try the code
  // again instead. The API redeems nothing when it refuses a callback. The
  // Broker spends a code that it refuses.

  it("refuses a code that names a callback the API does not serve, and leaves the code unspent", async () => {
    const { code, verifier } = await authorizeAsTheApp();
    const refused = await postToTheApi({
      code,
      code_verifier: verifier,
      redirect_uri: unregisteredCallback,
    });
    expect(refused.status).toBe(400);

    const signedIn = await signInAsTheApp({ code, verifier });
    expect(
      signedIn.status,
      "the same code at the app's own callback, after the API turned it away: " +
        JSON.stringify(signedIn.body),
    ).toBe(200);
  });

  it("serves its web callback too, and leaves the refusal of the app's code there to the Broker", async () => {
    // The API accepts this callback, so the refusal is the Broker's: it issued
    // the code for the app's callback.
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
    // ADR-0022 relies on the verifier staying in the app. `plain` would put it
    // in the authorization request.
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
