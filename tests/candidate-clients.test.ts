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

/** A setting that could not be told apart from another would hide a
 *  difference, so this refuses one instead. */
function settingsOf(client: Realm): Settings {
  const settings: Settings = {};
  const clientId = String(client["clientId"]);
  const set = (path: string, value: string): void => {
    if (path in settings) {
      throw new Error(
        `${clientId} has two settings at ${path}, so a comparison would read only one of them.`,
      );
    }
    settings[path] = value;
  };
  const write = (path: string, value: unknown): void => {
    if (
      Array.isArray(value) &&
      value.every((item) => typeof item === "string")
    ) {
      set(path, JSON.stringify(value.toSorted()));
    } else if (Array.isArray(value)) {
      // Keycloak's mappers: the name is the identity of each one.
      for (const item of value as ReadonlyArray<unknown>) {
        const name =
          item !== null && typeof item === "object"
            ? (item as Realm)["name"]
            : undefined;
        if (typeof name !== "string" || name === "") {
          throw new Error(
            `${clientId} has an entry with no name in ${path}: ${JSON.stringify(item)}. Teach settingsOf to tell its entries apart.`,
          );
        }
        write(`${path}[${name}]`, item);
      }
    } else if (value !== null && typeof value === "object") {
      for (const [key, inner] of Object.entries(value)) {
        write(path === "" ? key : `${path}.${key}`, inner);
      }
    } else {
      set(path, JSON.stringify(value));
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

/**
 * The settings left out above name one application. So each one is checked
 * here against the rule that `brokeredAppClient` in `derive.ts` follows, and
 * not against another application's value.
 */
const placeholder = (name: string): RegExp =>
  new RegExp(`^\\$\\{${name}:(?<fallback>[^}]+)\\}$`);

function fallbackOf(name: string, value: unknown): string | undefined {
  return placeholder(name).exec(String(value))?.groups?.fallback;
}

describe.each([
  [
    CANDIDATE_CONFIDENTIAL_CLIENT.id,
    CANDIDATE_CONFIDENTIAL_CLIENT,
    "confidential",
  ],
  [CANDIDATE_PUBLIC_CLIENT.id, CANDIDATE_PUBLIC_CLIENT, "public"],
] as const)(
  "%s keeps to its own addresses and tokens",
  (clientId, expected, shape) => {
    const client = declaredInTestingLayer(clientId);
    const settings = settingsOf(client);
    const baseUrl = String(client["baseUrl"]);
    const redirectUris = client["redirectUris"] as ReadonlyArray<string>;

    // The defaults are the addresses that `tests/clients.ts` gives the cases
    // against a running Broker, which check that they are exact.
    it("reads its addresses from the run, with the defaults the cases use", () => {
      expect({
        base: fallbackOf("CONFORMANCE_CANDIDATE_BASE_URL", baseUrl),
        redirectUris: redirectUris.map((uri) =>
          fallbackOf("CONFORMANCE_CANDIDATE_REDIRECT_URI", uri),
        ),
      }).toEqual({
        base: new URL(expected.redirectUri).origin,
        redirectUris: [expected.redirectUri],
      });
    });

    it("returns a Person after sign-out to its own base address", () => {
      expect(settings["attributes.post.logout.redirect.uris"]).toBe(
        JSON.stringify(baseUrl),
      );
    });

    it("is the audience of its own tokens alone", () => {
      expect(
        settings["protocolMappers[audience].config.included.client.audience"],
      ).toBe(JSON.stringify(clientId));
    });

    it(`has the credentials of a ${shape} client`, () => {
      expect({
        publicClient: client["publicClient"],
        clientAuthenticatorType: client["clientAuthenticatorType"],
        hasSecret:
          typeof client["secret"] === "string" && client["secret"] !== "",
      }).toEqual(
        shape === "confidential"
          ? {
              publicClient: false,
              clientAuthenticatorType: "client-secret",
              hasSecret: true,
            }
          : {
              publicClient: true,
              clientAuthenticatorType: undefined,
              hasSecret: false,
            },
      );
    });
  },
);
