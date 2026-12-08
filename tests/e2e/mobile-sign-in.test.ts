import { beforeAll, describe, expect, it } from "vitest";
import {
  Browser,
  attempt,
  createPkce,
  follow,
  formsOn,
} from "../brokered-app.ts";
import { PERSON_IDENTIFIER, configured, fetchDiscovery } from "../broker.ts";
import { CONFIDENTIAL_CLIENT, type Client } from "../clients.ts";
import { aPersonWithACredential } from "../registering.ts";
import { requireAnswering } from "./composition.ts";

/**
 * A mobile Brokered App signing a Person in, in the split flow ADR-0007
 * describes and ADR-0022 registers a callback for: the app gets the
 * authorization code in the system browser and its API redeems it.
 *
 * `lostatnight-sign-in.test.ts` acts as the Person and lets the application
 * drive. This one has no application to drive — the clients are Flutter apps,
 * and a Dart build needs a device — so it acts as the app's browser half
 * itself, with the parameters those apps send, and hands what comes back to
 * the API exactly as the app does. What it leaves unexercised is therefore the
 * Dart and nothing else.
 *
 * One table row per mobile app. Each API redeems the code with a module of its
 * own (ADR-0021), so a row names where that API listens and nothing else: the
 * contract the cases hold is the same for every one of them.
 *
 * It never redeems the code. That is the claim: the secret is the API's, so an
 * app that held one would not need this shape at all.
 *
 * **Each run signs in as a Person nobody has met before** (ADR-0020: these
 * tests hold on a composition somebody has already used). The first case
 * asserts that the API turns the app's code into a token, and that only
 * happens on a Person the API has no account for yet — so a case that reached
 * for the realm's `demo` Identity passed once and then failed with the
 * address already taken, which is `issue #337`. Registering a Person costs one
 * mail and makes the case independent of every earlier run.
 */

interface MobileApp {
  /** The client the app starts the flow with: the application's registration,
   *  at the mobile callback beside the web one (ADR-0022). The secret is named
   *  only so the refusals below can try to use it, the way an interceptor on
   *  the device's URL bus could not. */
  client: Client;
  api: string;
  /** The web app's callback, the other address the API serves. */
  webCallback: string;
  /** Where the app posts the code, the verifier and the callback it used. */
  signIn: string;
  /** Where the token the app stored is read back as an account. */
  account: string;
  /** A path under the same scheme that neither the Broker nor the API serves. */
  unregisteredCallback: string;
}

function mobileApp(
  prefix: string,
  name: string,
  scheme: string,
  paths: { signIn: string; account: string },
): MobileApp {
  const api = configured(`${prefix}_API_BASE_URL`);
  return {
    client: {
      id: configured(`${prefix}_CLIENT_ID`),
      name,
      secret: configured(`${prefix}_CLIENT_SECRET`),
      redirectUri: `${scheme}:/oauth2redirect`,
    },
    api,
    webCallback: `${configured(`${prefix}_WEB_BASE_URL`)}/auth/ibercivis/callback`,
    signIn: `${api}${paths.signIn}`,
    account: `${api}${paths.account}`,
    unregisteredCallback: `${scheme}:/somebody-elses-callback`,
  };
}

const MOBILE_APPS: ReadonlyArray<MobileApp> = [
  mobileApp("GEONITY", "Geonity", "es.ibercivis.geonity", {
    signIn: "/api/users/auth/ibercivis/",
    account: "/api/users/authentication/user/",
  }),
  mobileApp("OPENRED", "OpenRed", "es.ibercivis.openred", {
    signIn: "/dj-rest-auth/ibercivis/",
    account: "/dj-rest-auth/user/",
  }),
];

/** The Person every case below signs in as, registered once for the file. */
let person: { address: string; password: string };

beforeAll(async () => {
  // Fails rather than skips when the composition is not up, because a skip is
  // a green run that checked nothing (ADR-0020).
  await requireAnswering(
    MOBILE_APPS.flatMap((app) => [app.api, new URL(app.webCallback).origin]),
  );
  for (const app of MOBILE_APPS) await requireTheSignIn(app);
  // Registered through the web client, which is the one whose sign-in page
  // offers registration. The Person belongs to the realm, so every mobile
  // client signs the same one in.
  person = await aPersonWithACredential(CONFIDENTIAL_CLIENT);
});

async function requireTheSignIn({ signIn }: MobileApp): Promise<void> {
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

interface Authorized {
  code: string;
  verifier: string;
}

/**
 * The app's half: starts the code flow in the system browser and comes back
 * with the code and the verifier, unredeemed.
 *
 * The parameters are the ones `flutter_appauth` sends — PKCE S256, `openid`
 * and `email`, and no `nonce`, which ADR-0016 asks of no client here.
 */
async function authorizeAsTheApp({
  client: MOBILE,
}: MobileApp): Promise<Authorized> {
  const browser = new Browser();
  const { verifier, challenge, method } = createPkce("S256");
  const { authorization_endpoint } = await fetchDiscovery();
  const query = new URLSearchParams({
    client_id: MOBILE.id,
    redirect_uri: MOBILE.redirectUri,
    response_type: "code",
    scope: "openid email",
    code_challenge: challenge,
    code_challenge_method: method,
  });
  let response = await browser.get(
    `${authorization_endpoint}?${query.toString()}`,
  );

  // Signing in, and consenting if this Person has not consented to this
  // application before: the Broker remembers a grant, so the second page is
  // there or not depending on what earlier runs left behind.
  for (let question = 0; question < 3; question += 1) {
    const landing = await follow(browser, response, MOBILE);
    if (landing.at === "the application") {
      const code = new URL(landing.location).searchParams.get("code");
      if (!code) {
        throw new Error(
          `The app's own scheme was reached without a code: ${landing.location}`,
        );
      }
      return { code, verifier };
    }
    const signIn = formsOn(landing.page).find(
      (form) => "username" in form.fields && "password" in form.fields,
    );
    const consent = formsOn(landing.page).find(
      (form) => "accept" in form.controls,
    );
    if (signIn) {
      response = await browser.postForm(signIn.action, {
        ...signIn.fields,
        username: person.address,
        password: person.password,
        login: signIn.controls.login ?? "",
      });
    } else if (consent) {
      response = await browser.postForm(consent.action, {
        ...consent.fields,
        accept: consent.controls.accept ?? "",
      });
    } else {
      throw new Error(`The Broker asked something else at ${landing.page.url}`);
    }
  }
  throw new Error(
    "The dialogue asked more questions than this app can answer.",
  );
}

interface Answered {
  status: number;
  body: Record<string, unknown>;
}

/** Posts to the API the way the app does: JSON, and no credential of its
 *  own — the code is what it has. */
async function postToTheApi(
  { signIn }: MobileApp,
  payload: Record<string, unknown>,
): Promise<Answered> {
  const response = await fetch(signIn, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  return {
    status: response.status,
    body: (await response.json()) as Record<string, unknown>,
  };
}

describe.each(MOBILE_APPS.map((app) => [app.client.name, app] as const))(
  "%s's mobile app, in the split flow",
  (_, app) => {
    const MOBILE = app.client;

    it("turns the app's code into the token a password sign-in gives it", async () => {
      const { code, verifier } = await authorizeAsTheApp(app);

      const signedIn = await postToTheApi(app, {
        code,
        code_verifier: verifier,
        redirect_uri: MOBILE.redirectUri,
      });
      expect(
        signedIn.status,
        `the API refused a sign-in that should have worked: ${JSON.stringify(signedIn.body)}`,
      ).toBe(200);
      // The app stores this and sends it as `Authorization: Token ...`, as it
      // does for a password sign-in. Nothing else comes back: an ID token in
      // this answer would be the phone holding what ADR-0007 keeps off it.
      expect(Object.keys(signedIn.body)).toEqual(["key"]);

      const who = await fetch(app.account, {
        headers: { authorization: `Token ${signedIn.body.key as string}` },
      });
      expect(who.status, "the token the app stored authenticates").toBe(200);
      // The account the API holds for them, which is the application's record
      // of the Person rather than the Person.
      const account = (await who.json()) as Record<string, unknown>;
      expect(
        account.ibercivis_account_id,
        "the Person Identifier the Broker minted, on the account",
      ).toMatch(PERSON_IDENTIFIER);

      // Spent: the code bought one token and buys no second one, so a code read
      // off the device's URL bus after the app has used it is worth nothing.
      const replayed = await postToTheApi(app, {
        code,
        code_verifier: verifier,
        redirect_uri: MOBILE.redirectUri,
      });
      expect(replayed.status, "a replayed code is refused").toBe(400);
    });

    it("refuses a code that names a callback it does not serve", async () => {
      const { code, verifier } = await authorizeAsTheApp(app);
      const refused = await postToTheApi(app, {
        code,
        code_verifier: verifier,
        redirect_uri: app.unregisteredCallback,
      });
      expect(refused.status).toBe(400);
      // Named under the field, which is the API turning the callback away before
      // it redeems anything -- a refusal from the Broker would arrive under
      // `non_field_errors` instead, after the code had been spent against it.
      expect(Object.keys(refused.body)).toContain("redirect_uri");

      // The same code at the other callback the API does serve: the list is a
      // list, not a refusal of everything but one address. It gets as far as the
      // Broker, which refuses it because the code was issued to the app.
      const listed = await postToTheApi(app, {
        code,
        code_verifier: verifier,
        redirect_uri: app.webCallback,
      });
      expect(listed.status).toBe(400);
      expect(Object.keys(listed.body)).toContain("non_field_errors");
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
        const refused = await attempt(MOBILE, { pkce, nonce: null });
        expect(refused.outcome, `PKCE ${sent} was accepted`).toBe(
          "refused-at-authorization",
        );
      }

      const elsewhere = await attempt(
        {
          ...MOBILE,
          redirectUri: app.unregisteredCallback,
        },
        { nonce: null },
      );
      expect(
        elsewhere.outcome,
        "an unregistered scheme path was accepted",
      ).toBe("refused-at-authorization");
    });
  },
);
