import { describe, expect, it } from "vitest";
import {
  CLIENT_TYPES,
  CONFIDENTIAL_CLIENT,
  CONFORMANCE_SUITE_CLIENT,
  type Client,
  PUBLIC_CLIENT,
} from "./clients.ts";
import { authenticate, everyPlace, introspect } from "./brokered-app.ts";
import { PERSON_IDENTIFIER } from "./broker.ts";
import { AFFIRMING_SOURCE_A, arriving } from "./mock-identity-source.ts";
import { brokeredAppsAsClients } from "./realm.ts";

// The Person Identifier (ADR-0002), read only in what the Broker hands over.

const NOT_SCOPED =
  "The Person Identifier is not <uuid>@ibercivis.es. A bare UUID here means " +
  "the Person Identifier mapper did not run: the realm declares a mapper " +
  "type the running Keycloak does not have, which Keycloak accepts without " +
  "a word. Rebuild the Broker with `pnpm broker:reset`.";

/** The Broker emits none of these (ADR-0003). */
const AUTHORISATION_CLAIMS = [
  "roles",
  "realm_access",
  "resource_access",
  "groups",
  "entitlements",
  "eduperson_entitlement",
];

/** OpenID Connect's standard Profile claims. Why none: ADR-0002. */
const PROFILE_CLAIMS = [
  "name",
  "given_name",
  "family_name",
  "middle_name",
  "nickname",
  "preferred_username",
  "profile",
  "picture",
  "website",
  "gender",
  "birthdate",
  "zoneinfo",
  "locale",
  "updated_at",
  "address",
  "phone_number",
];

/** User story 35 of the spec. An application stores every claim it is handed,
 *  so the Broker has to withhold these. */
const SOURCE_CLAIMS = [
  "identity_provider",
  "identity_provider_identity",
  "idp",
];

describe.each(CLIENT_TYPES)(
  "a %s Brokered App knows the Person by their Person Identifier",
  (_shape, client) => {
    it("receives it in sub and in voperson_id, scoped with the organisation's domain", async () => {
      const { claims } = await authenticate(client);

      expect(claims.sub, NOT_SCOPED).toMatch(PERSON_IDENTIFIER);
      expect(claims.voperson_id).toBe(claims.sub);
    });

    it("receives the same one everywhere it can look", async () => {
      const { idToken, places } = await everyPlace(client);

      for (const [place, body] of places) {
        expect(body.sub, `sub in ${place}`).toBe(idToken.sub);
        expect(body.voperson_id, `voperson_id in ${place}`).toBe(idToken.sub);
      }
    });

    it("receives the same one each time the Person arrives", async () => {
      // Two separate browsers, so two separate sessions at the Broker:
      // nothing carries over between the arrivals but the Person.
      const first = await authenticate(client);
      const second = await authenticate(client);

      expect(second.claims.sub).toBe(first.claims.sub);
    });

    it("receives no role and no entitlement, anywhere", async () => {
      const { places } = await everyPlace(client);

      for (const [place, body] of places) {
        for (const claim of AUTHORISATION_CLAIMS) {
          expect(body, `${claim} in ${place}`).not.toHaveProperty(claim);
        }
      }
    });

    it("receives no Profile, anywhere", async () => {
      const { places } = await everyPlace(client);

      for (const [place, body] of places) {
        for (const claim of PROFILE_CLAIMS) {
          expect(body, `${claim} in ${place}`).not.toHaveProperty(claim);
        }
      }
    });

    it("receives nothing about how the Person signed in, anywhere", async () => {
      // Through an Identity Source too: only then does Keycloak have an
      // identity_provider it could hand over.
      const arrivals = [
        ["with a Local Credential", {}],
        [
          "through an Identity Source",
          arriving(AFFIRMING_SOURCE_A, "merge-verified"),
        ],
      ] as const;

      for (const [how, options] of arrivals) {
        const { places } = await everyPlace(client, options);
        for (const [place, body] of places) {
          for (const claim of SOURCE_CLAIMS) {
            expect(
              body,
              `${claim} in ${place}, arriving ${how}`,
            ).not.toHaveProperty(claim);
          }
        }
      }
    });
  },
);

// Why only its own: `docs/broker/clients.md`, "An audience per client".
describe("a confidential Brokered App introspects its own tokens", () => {
  it("is told the token is active, and whose it is", async () => {
    const { claims, accessToken } = await authenticate(CONFIDENTIAL_CLIENT);

    const { status, body } = await introspect(CONFIDENTIAL_CLIENT, accessToken);

    expect(status).toBe(200);
    expect(body.active).toBe(true);
    expect(body.sub).toBe(claims.sub);
  });

  it("is told nothing about a token issued to another application", async () => {
    const { accessToken } = await authenticate(PUBLIC_CLIENT);

    const { body } = await introspect(CONFIDENTIAL_CLIENT, accessToken);

    expect(body.active).toBe(false);
    expect(body).not.toHaveProperty("sub");
  });
});

/**
 * Each client declares its own mapper (`docs/broker/clients.md`, "Mappers on
 * each client, not in a shared scope"), so this holds only while every client
 * is configured alike. The Conformance Suite compares each candidate with its
 * own client alone (ADR-0029), so its client is compared with every Brokered
 * App's registration.
 */

describe("one Person receives the same sub at every client", () => {
  const OTHERS: ReadonlyArray<[string, Client]> = [
    ...CLIENT_TYPES.map(([shape, client]): [string, Client] => [
      `the ${shape} stand-in`,
      client,
    ]),
    ...brokeredAppsAsClients().map(({ name, client }): [string, Client] => [
      name,
      client,
    ]),
  ];

  it.each(OTHERS)(
    "at the Conformance Suite's client and at %s",
    async (_name, client) => {
      const suite = await authenticate(CONFORMANCE_SUITE_CLIENT);
      const other = await authenticate(client);

      expect(suite.claims.sub, NOT_SCOPED).toMatch(PERSON_IDENTIFIER);
      expect(other.claims.sub).toBe(suite.claims.sub);
    },
  );
});
