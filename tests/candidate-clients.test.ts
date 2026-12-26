import { describe, expect, it } from "vitest";
import {
  type Realm,
  expandBrokeredApps,
  readDeclaration,
} from "../broker/realm/derive.ts";
import {
  CANDIDATE_CONFIDENTIAL_CLIENT,
  CANDIDATE_PUBLIC_CLIENT,
} from "./clients.ts";

/**
 * A generic candidate client is the client of an application that is not yet
 * integrated (`docs/broker/clients.md`, "Two clients for a Candidate not yet
 * integrated"). If it allowed more than a Brokered App's client, the suite
 * would pass an application that the production Broker then refuses.
 *
 * So every setting must equal the same setting of each Brokered App's client.
 * A setting is left out only when it names one application: its id, its
 * addresses, its secret, its logo. The public client may also differ in what
 * makes it public.
 */

/** A setting written as its path, so that a difference names where it is. */
type Settings = Record<string, string>;

function settingsOf(client: Realm): Settings {
  const settings: Settings = {};
  const write = (path: string, value: unknown): void => {
    if (
      Array.isArray(value) &&
      value.every((item) => typeof item === "string")
    ) {
      settings[path] = JSON.stringify(value.toSorted());
    } else if (Array.isArray(value)) {
      // Keycloak's mappers: the name is the identity of each one.
      for (const item of value as ReadonlyArray<Realm>) {
        write(`${path}[${String(item["name"])}]`, item);
      }
    } else if (value !== null && typeof value === "object") {
      for (const [key, inner] of Object.entries(value)) {
        write(path === "" ? key : `${path}.${key}`, inner);
      }
    } else {
      settings[path] = JSON.stringify(value);
    }
  };
  write("", client);
  return settings;
}

/** The settings that name one application. */
const OF_ONE_APPLICATION = new Set([
  "clientId",
  "name",
  "description",
  "baseUrl",
  "redirectUris",
  "secret",
  "attributes.post.logout.redirect.uris",
  "attributes.backchannel.logout.url",
  "attributes.logoUri",
  "protocolMappers[audience].config.included.client.audience",
]);

/** What makes a client public: no secret, so no way to send one. A browser
 *  application also redeems its code from its own origin, so the token
 *  endpoint must answer that origin. The case below says which one. */
const OF_A_PUBLIC_CLIENT = new Set([
  "publicClient",
  "clientAuthenticatorType",
  "webOrigins",
]);

function differences(
  candidate: Settings,
  brokeredApp: Settings,
  allowed: ReadonlySet<string>,
): ReadonlyArray<string> {
  const paths = new Set([
    ...Object.keys(candidate),
    ...Object.keys(brokeredApp),
  ]);
  return [...paths]
    .filter((path) => !allowed.has(path))
    .filter((path) => candidate[path] !== brokeredApp[path])
    .map(
      (path) =>
        `${path}: ${candidate[path] ?? "unset"}, where the Brokered App has ${brokeredApp[path] ?? "unset"}`,
    )
    .toSorted();
}

const declaration = readDeclaration();

const brokeredApps = (expandBrokeredApps(declaration.base)["clients"] ??
  []) as ReadonlyArray<Realm>;

function declaredInTestingLayer(clientId: string): Realm {
  const client = (
    (declaration.testing["clients"] ?? []) as ReadonlyArray<Realm>
  ).find((declared) => declared["clientId"] === clientId);
  if (client === undefined) {
    throw new Error(
      `The testing layer declares no client ${clientId}: see tests/clients.ts.`,
    );
  }
  return client;
}

describe.each([
  ["confidential", CANDIDATE_CONFIDENTIAL_CLIENT.id, OF_ONE_APPLICATION],
  [
    "public",
    CANDIDATE_PUBLIC_CLIENT.id,
    new Set([...OF_ONE_APPLICATION, ...OF_A_PUBLIC_CLIENT]),
  ],
])("the %s generic candidate client", (_shape, clientId, allowed) => {
  it("is compared with at least one Brokered App", () => {
    expect(brokeredApps.length).toBeGreaterThan(0);
  });

  it.each(brokeredApps.map((client) => [String(client["name"]), client]))(
    "allows nothing that %s's client does not",
    (_name, brokeredApp) => {
      const candidate = settingsOf(declaredInTestingLayer(clientId));

      expect(differences(candidate, settingsOf(brokeredApp), allowed)).toEqual(
        [],
      );
    },
  );
});

describe("the origins a generic candidate client accepts requests from", () => {
  // `+` is the origin of each redirect URI, so with one exact redirect URI it
  // is the candidate's own origin, and never another.
  it.each([
    [CANDIDATE_PUBLIC_CLIENT.id, ["+"]],
    [CANDIDATE_CONFIDENTIAL_CLIENT.id, []],
  ])("for %s are %j", (clientId, origins) => {
    expect(declaredInTestingLayer(clientId)["webOrigins"]).toEqual(origins);
  });
});
