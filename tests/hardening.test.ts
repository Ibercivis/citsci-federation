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

/** Why: `docs/broker/clients.md`, "Code flow only, for every client". The cases
 *  send requests, because the configuration does not show what is refused. */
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
      // The `plain` challenge is the verifier itself, readable in the URL.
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
      // Checking only a verifier that is sent would make PKCE optional.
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

    // `code id_token` too, although it returns no access token.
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

      // The client's check or the realm's, whichever comes first.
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

/** Why no redirect URI is a pattern: `docs/broker/clients.md`, "No redirect URI
 *  here is a pattern". The registered address is asked for too, to show that a
 *  refusal is about the address. */
describe.each(EVERY_BROKERED_APP_CALLBACK)(
  "the Broker sends a code for %s nowhere else",
  (_callback, client) => {
    it("takes the address as registered", async () => {
      const answer = await answerFor(client, client.redirectUri);

      expect(answer.status).toBe(200);
      expect(answer.html).not.toContain(NOT_ITS_ADDRESS);
    });

    // With the slash, `elsewhere` would be below the callback, not beside it.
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
  // ADR-0016. Only the realm's policy can refuse the misconfigured client.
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
  // only written". django-allauth sends no nonce.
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

  // django-allauth uses the first method in discovery's
  // `token_endpoint_auth_methods_supported`, which is `client_secret_basic`.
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
  // The library of the Observatorio (`issue #326`). It refuses the sign-in when
  // the `nonce` claim is missing or differs.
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
  // For `Ibercivis/citsci-federation-example` (issue #491). x/oauth2 leaves
  // client_id out of the form when it sends the secret in the header.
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

  // RFC 6749 names it `invalid_client`; Keycloak says `unauthorized_client`.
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
