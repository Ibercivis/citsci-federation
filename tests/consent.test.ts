import { describe, expect, it } from "vitest";
import { CLIENT_TYPES } from "./clients.ts";
import { authenticate } from "./brokered-app.ts";

/** `prompt=consent`, because the Broker remembers a grant per application. Why
 *  the page still shows that the client requires consent:
 *  `docs/broker/clients.md`, "Consent required on every client". */
describe.each(CLIENT_TYPES)(
  "the Broker asks a Person to consent before a %s Brokered App receives anything",
  (_shape, client) => {
    it("shows a consent page naming the application, and completes once accepted", async () => {
      const { asked, claims } = await authenticate(client, {
        params: { prompt: "consent" },
      });

      const consent = asked.find((question) => question.kind === "consent");
      expect(
        consent,
        "The Broker asked for no consent. Consent is what names the " +
          "application to the Person and lists what it will receive; " +
          "without it they hand over an identity to something unnamed.",
      ).toBeDefined();
      expect(consent?.html).toContain(client.name);
      expect(claims.sub).toEqual(expect.any(String));
    });
  },
);
