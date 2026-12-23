import { describe, expect, it } from "vitest";
import { CLIENT_TYPES } from "./clients.ts";
import { authenticate } from "./brokered-app.ts";
import { ISSUER } from "./broker.ts";

describe.each(CLIENT_TYPES)(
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
