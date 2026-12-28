import { describe, expect, it } from "vitest";
import {
  CANDIDATE_CLIENTS,
  CANDIDATE_PUBLIC_CLIENT,
  CLIENT_TYPES,
  type Client,
  PUBLIC_CLIENT,
} from "./clients.ts";
import { authenticate } from "./brokered-app.ts";
import { ISSUER, fetchDiscovery } from "./broker.ts";

describe.each([...CLIENT_TYPES, ...CANDIDATE_CLIENTS])(
  "a %s Brokered App authenticates a Person at the Broker",
  (_shape, client) => {
    it("completes an authorization code flow with PKCE S256", async () => {
      const { claims } = await authenticate(client);

      expect(claims.sub).toEqual(expect.any(String));
      expect(claims.aud).toBe(client.id);
    });

    it("issues tokens whose iss is the configured issuer", async () => {
      // The string this repository configures, never one read from the Broker
      // (ADR-0002).
      const { claims } = await authenticate(client);

      expect(claims.iss).toBe(ISSUER);
    });
  },
);

/** The browser, not the Broker, enforces CORS, and Node's `fetch` does not:
 *  so the case reads the header that a browser would act on. No code is
 *  redeemed, because Keycloak answers the origin once it knows the client. */
async function tokenAnswerFrom(
  client: Client,
  origin: string,
): Promise<{ status: number; allowedOrigin: string | null }> {
  const { token_endpoint } = await fetchDiscovery();
  const response = await fetch(token_endpoint, {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      origin,
    },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      client_id: client.id,
      redirect_uri: client.redirectUri,
      code: "no-code",
    }).toString(),
  });
  return {
    status: response.status,
    allowedOrigin: response.headers.get("access-control-allow-origin"),
  };
}

describe.each([
  ["public", PUBLIC_CLIENT],
  ["generic public candidate", CANDIDATE_PUBLIC_CLIENT],
])("a %s Brokered App redeems its code in the browser", (_shape, client) => {
  const own = new URL(client.redirectUri).origin;

  it("is answered at the token endpoint from its own origin", async () => {
    expect((await tokenAnswerFrom(client, own)).allowedOrigin).toBe(own);
  });

  it("is refused there from another origin", async () => {
    expect(await tokenAnswerFrom(client, "https://elsewhere.example")).toEqual({
      status: 403,
      allowedOrigin: null,
    });
  });
});
