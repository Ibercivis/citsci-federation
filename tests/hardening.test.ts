import { describe, expect, it } from "vitest";
import {
  CANDIDATE_CLIENTS,
  CANDIDATE_PUBLIC_CLIENT,
  CONFIDENTIAL_CLIENT,
  type Client,
  CLIENTS_SENDING_UNSAFE_REQUESTS,
  MISCONFIGURED_CLIENT,
  PUBLIC_CLIENT,
} from "./clients.ts";
import {
  Browser,
  attempt,
  createPkce,
  requestAuthorization,
} from "./brokered-app.ts";
import { asImported, declaredClients } from "./realm.ts";

/**
 * Why a policy refuses these flows: `docs/broker/clients.md`, "Code flow only,
 * for every client". Every case reads what a Brokered App receives, never the
 * configuration: a case that read the configuration would pass against a
 * provider that refuses nothing.
 */
describe.each(CLIENTS_SENDING_UNSAFE_REQUESTS)(
  "the Broker refuses an unsafe request from the %s client",
  (_shape, client) => {
    it("refuses an authorization request that offers no PKCE", async () => {
      const result = await attempt(client, { pkce: null });

      expect(result).toEqual({
        outcome: "refused-at-authorization",
        error: "invalid_request",
      });
    });

    it("refuses a PKCE challenge sent with a method it does not define", async () => {
      const { challenge } = createPkce("S256");
      const result = await attempt(client, {
        pkce: null,
        params: { code_challenge: challenge, code_challenge_method: "S512" },
      });

      expect(result).toEqual({
        outcome: "refused-at-authorization",
        error: "invalid_request",
      });
    });

    it("refuses a PKCE challenge sent with the plain method", async () => {
      // `plain` sends the verifier itself as the challenge, so anyone who
      // reads the authorization request can redeem the code.
      const result = await attempt(client, { pkce: createPkce("plain") });

      expect(result).toEqual({
        outcome: "refused-at-authorization",
        error: "invalid_request",
      });
    });

    it("refuses to redeem a code with a verifier that does not match the challenge", async () => {
      const result = await attempt(client, {
        pkce: createPkce("S256"),
        verifier: createPkce("S256").verifier,
      });

      expect(result).toEqual({
        outcome: "refused-at-token",
        status: 400,
        error: "invalid_grant",
      });
    });

    it("refuses to redeem a code with no verifier at all", async () => {
      // An interceptor has no verifier, so it sends none. A Broker that checks
      // only a verifier it is offered makes PKCE optional.
      const result = await attempt(client, {
        pkce: createPkce("S256"),
        verifier: null,
      });

      expect(result).toEqual({
        outcome: "refused-at-token",
        status: 400,
        error: "invalid_grant",
      });
    });

    // `code id_token` returns no access token, but the Broker allows the code
    // flow and nothing beside it.
    it.each([
      "token",
      "id_token",
      "id_token token",
      "code token",
      "code id_token",
      "code id_token token",
    ])("refuses response_type=%s", async (responseType) => {
      const result = await attempt(client, {
        pkce: createPkce("S256"),
        params: { response_type: responseType },
      });

      // The error names only the check that caught the request first: the
      // client's (`unauthorized_client`) or the realm's (`invalid_request`).
      expect(result).toEqual({
        outcome: "refused-at-authorization",
        error: expect.stringMatching(/^(unauthorized_client|invalid_request)$/),
      });
    });
  },
);

/** With the generic candidate clients, whose redirect URI is exact too. */
const EVERY_BROKERED_APP_CALLBACK: ReadonlyArray<[string, Client]> = [
  ...declaredClients("base").flatMap((declared) =>
    declared.redirectUris
      .map(asImported)
      .map((redirectUri): [string, Client] => [
        `${declared.name} at ${redirectUri}`,
        { id: asImported(declared.clientId), name: declared.name, redirectUri },
      ]),
  ),
  ...CANDIDATE_CLIENTS,
];

const NOT_ITS_ADDRESS = "Invalid parameter: redirect_uri";

async function answerFor(
  client: Client,
  redirectUri: string,
): Promise<{ status: number; html: string }> {
  const { challenge } = createPkce("S256");
  const response = await requestAuthorization(new Browser(), client, {
    redirect_uri: redirectUri,
    nonce: "redirect-uri",
    code_challenge: challenge,
    code_challenge_method: "S256",
  });
  return { status: response.status, html: await response.text() };
}

/**
 * Why no redirect URI is a pattern: `docs/broker/clients.md`, "No redirect URI
 * here is a pattern". The registered address is asked for too, so that a
 * refusal is the address's and not another fault in the request.
 */
describe.each(EVERY_BROKERED_APP_CALLBACK)(
  "the Broker sends a code for %s nowhere else",
  (_callback, client) => {
    it("takes the address as registered", async () => {
      const answer = await answerFor(client, client.redirectUri);

      expect(answer.status).toBe(200);
      expect(answer.html).not.toContain(NOT_ITS_ADDRESS);
    });

    // Without the trailing slash, `new URL("elsewhere", …)` is a sibling of
    // the callback, not a page below it.
    const callback = client.redirectUri.replace(/\/$/, "");
    it.each([
      ["beside it", new URL("elsewhere", callback).href],
      ["below it", `${callback}/elsewhere`],
    ])("refuses an address %s", async (_where, address) => {
      const answer = await answerFor(client, address);

      expect(answer.status).toBe(400);
      expect(answer.html).toContain(NOT_ITS_ADDRESS);
    });
  },
);

describe("the Broker holds a public Brokered App to a nonce", () => {
  // ADR-0016. The misconfigured client is public too, and only the realm's
  // policy can refuse it.
  it.each([
    ["public", PUBLIC_CLIENT],
    ["misconfigured", MISCONFIGURED_CLIENT],
    ["generic public candidate", CANDIDATE_PUBLIC_CLIENT],
  ])(
    "refuses the %s client an authorization request with no nonce",
    async (_shape, client) => {
      const result = await attempt(client, {
        pkce: createPkce("S256"),
        nonce: null,
      });

      expect(result).toEqual({
        outcome: "refused-at-authorization",
        error: "invalid_request",
      });
    },
  );
});

describe("the Broker takes a confidential Brokered App as the libraries write it", () => {
  // `docs/agents/brokered-app-integration.md`, "The criteria are asserted, not
  // only written". This is the request django-allauth sends, with no nonce.
  // Geonity (`issue #31`) sends it too, split between its web app and its API.
  it("authenticates a code flow that carries no nonce", async () => {
    const result = await attempt(CONFIDENTIAL_CLIENT, {
      pkce: createPkce("S256"),
      nonce: null,
      params: { scope: "openid email" },
    });

    expect(result).toMatchObject({ outcome: "authenticated" });
    if (result.outcome !== "authenticated") return;
    expect(result.claims).toHaveProperty("email");
  });

  // django-allauth picks the first method in discovery's
  // `token_endpoint_auth_methods_supported`, which is `client_secret_basic`.
  // So OpenRed (`issue #30`) redeems this way and Geonity in the form, on the
  // same library.
  it("authenticates a redemption whose secret is in the Authorization header", async () => {
    const result = await attempt(CONFIDENTIAL_CLIENT, {
      pkce: createPkce("S256"),
      nonce: null,
      clientAuth: "in the header",
      params: { scope: "openid email" },
    });

    expect(result).toMatchObject({ outcome: "authenticated" });
  });
});

describe("the Broker takes a confidential Brokered App as python-social-auth writes it", () => {
  // The Observatorio (`issue #326`) signs in through python-social-auth, which
  // refuses the sign-in when the `nonce` claim is missing or differs. `attempt`
  // checks this too, in every flow that sends one.
  it("authenticates a code flow that carries a nonce, and echoes it back", async () => {
    const nonce = "a-nonce-the-application-will-compare";
    const result = await attempt(CONFIDENTIAL_CLIENT, {
      pkce: createPkce("S256"),
      nonce,
      clientAuth: "in the header",
      params: { scope: "openid email" },
    });

    expect(result).toMatchObject({ outcome: "authenticated" });
    if (result.outcome !== "authenticated") return;
    expect(result.claims).toMatchObject({ nonce });
    expect(result.claims).toHaveProperty("email");
  });

  // Why the Observatorio narrows its scope: docs/broker/clients.md, "No
  // `profile` client scope".
  it("refuses a request for a scope the client was not granted", async () => {
    const result = await attempt(CONFIDENTIAL_CLIENT, {
      pkce: createPkce("S256"),
      params: { scope: "openid profile email" },
    });

    expect(result).toEqual({
      outcome: "refused-at-authorization",
      error: "invalid_scope",
    });
  });
});

describe("the Broker takes a confidential Brokered App as go-oidc and x/oauth2 write it", () => {
  // The example in `Ibercivis/citsci-federation-example` (issue #491) signs in
  // through these two Go libraries. x/oauth2 sends the secret in the
  // Authorization header, and then it leaves client_id out of the form. The
  // application compares the nonce itself, as `attempt` does.
  it("authenticates a redemption that names the client in the header alone", async () => {
    const nonce = "a-nonce-go-oidc-leaves-to-the-application";
    const result = await attempt(CONFIDENTIAL_CLIENT, {
      pkce: createPkce("S256"),
      nonce,
      clientAuth: "in the header alone",
      params: { scope: "openid email" },
    });

    expect(result).toMatchObject({ outcome: "authenticated" });
    if (result.outcome !== "authenticated") return;
    expect(result.claims).toMatchObject({ nonce });
  });
});

describe("the Broker refuses to redeem a confidential Brokered App's code without its secret", () => {
  const { secret: _secret, ...unauthenticated } = CONFIDENTIAL_CLIENT;

  // RFC 6749 names a failed client authentication `invalid_client`; this
  // provider answers `unauthorized_client`. Either is the refusal.
  const clientNotAuthenticated = {
    outcome: "refused-at-token",
    status: 401,
    error: expect.stringMatching(/^(invalid_client|unauthorized_client)$/),
  };

  it("refuses a redemption that carries no secret", async () => {
    const result = await attempt(unauthenticated, { pkce: createPkce("S256") });

    expect(result).toEqual(clientNotAuthenticated);
  });

  it("refuses a redemption that carries the wrong secret", async () => {
    const result = await attempt(
      { ...CONFIDENTIAL_CLIENT, secret: "not-the-secret" },
      { pkce: createPkce("S256") },
    );

    expect(result).toEqual(clientNotAuthenticated);
  });
});
