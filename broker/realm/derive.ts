/**
 * Builds the one realm file that Keycloak imports, inside the image build:
 * `broker/README.md`, "Two layers, one realm". Keycloak gives no error for
 * most of the mistakes that this file and `flows.ts` refuse.
 */

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { checkFlows } from "./flows.ts";
import { type LocalizationTexts, readTexts } from "./texts.ts";

export type Realm = Record<string, unknown>;

export interface Declaration {
  base: Realm;
  testing: Realm;
  userProfile: object;
  texts: LocalizationTexts;
}

const MODES = ["testing", "production", "demo"];

export function derive(
  mode: string,
  declaration: Declaration,
  mockIdentitySourceIssuer = "",
): Realm {
  if (!MODES.includes(mode)) {
    throw new Error(
      `Unknown BROKER_MODE "${mode}": it is "testing", "production" or "demo".`,
    );
  }
  if ("components" in declaration.base) {
    throw new Error(
      'The base declares "components", which derive.ts builds from user-profile.json. Declare a component by changing derive.ts.',
    );
  }
  if ("localizationTexts" in declaration.base) {
    throw new Error(
      'The base declares "localizationTexts", which derive.ts builds from the files in texts/. Declare a text by adding texts/<locale>/<key>.txt, or .html for HTML.',
    );
  }
  if (BROKERED_APPS in declaration.testing) {
    throw new Error(
      `The testing layer declares "${BROKERED_APPS}", and only the base may: a stand-in client exists for the tests and is declared as a client there, where a Brokered App is one of the applications themselves. broker/README.md says which layer an addition belongs in.`,
    );
  }
  // Before the testing layer, so that `appendLayer` sees these client ids.
  const realm: Realm = expandBrokeredApps(declaration.base);
  checkUnique("base", realm);
  if (mode === "testing") {
    if (mockIdentitySourceIssuer === "") {
      throw new Error(
        "No MOCK_IDENTITY_SOURCE_ISSUER: the testing layer's Mock Identity Sources are reached at it. Declare it in .env.",
      );
    }
    const layer = withIssuer(
      declaration.testing,
      mockIdentitySourceIssuer,
    ) as Realm;
    checkUnique("testing layer", layer);
    for (const [field, entries] of Object.entries(layer)) {
      realm[field] = appendLayer(field, realm[field] ?? [], entries);
    }
  }
  checkFlows(realm);
  checkImitations(realm);
  realm["localizationTexts"] = declaration.texts;
  realm["components"] = userProfileComponent(declaration.userProfile);
  return realm;
}

/** Not a field of Keycloak's realm format: `expandBrokeredApps` removes it. */
const BROKERED_APPS = "brokeredApps";

/** What differs between applications: `docs/broker/clients.md`, "And one client
 *  per Brokered App". */
interface BrokeredApp {
  prefix: string;
  name: string;
  description: string;
  /** `docs/broker/clients.md`, "A base address on every client". */
  baseUrl: string;
  /** `docs/broker/clients.md`, "No redirect URI here is a pattern". */
  redirectUris: ReadonlyArray<string>;
  /** Only once the application serves the endpoint (ADR-0025, half 2). */
  backchannelLogoutUrl?: string;
  logo?: string;
}

const LOGOS = join(import.meta.dirname, "logos");

const LOGO_FILE = /^[a-z0-9-]+\.(svg|png)$/;

const LOGO_TYPES: Readonly<Record<string, string>> = {
  svg: "image/svg+xml",
  png: "image/png",
};

const logoUri = (logo: string): string =>
  `data:${LOGO_TYPES[logo.split(".").pop() ?? ""]};base64,${readFileSync(join(LOGOS, logo)).toString("base64")}`;

/** `docs/broker/clients.md`, "Mappers on each client". */
const personIdentifier = (claim: string) => ({
  name: claim,
  protocol: "openid-connect",
  protocolMapper: "oidc-person-identifier-mapper",
  config: {
    "person.identifier.scope": "ibercivis.es",
    "claim.name": claim,
    "id.token.claim": "true",
    "access.token.claim": "true",
    "userinfo.token.claim": "true",
    "introspection.token.claim": "true",
  },
});

/** Its sign-out settings: `docs/broker/clients.md`, "Signing out: the Broker
 *  session". */
function brokeredAppClient({
  prefix,
  name,
  description,
  baseUrl,
  redirectUris,
  backchannelLogoutUrl,
  logo,
}: BrokeredApp): Realm {
  const clientId = `\${${prefix}_CLIENT_ID}`;
  return {
    clientId,
    name,
    description,
    enabled: true,
    protocol: "openid-connect",
    publicClient: false,
    standardFlowEnabled: true,
    implicitFlowEnabled: false,
    directAccessGrantsEnabled: false,
    serviceAccountsEnabled: false,
    consentRequired: true,
    baseUrl,
    redirectUris: [...redirectUris],
    webOrigins: [],
    frontchannelLogout: false,
    attributes: {
      "pkce.code.challenge.method": "S256",
      "post.logout.redirect.uris": baseUrl,
      ...(backchannelLogoutUrl === undefined
        ? {}
        : { "backchannel.logout.url": backchannelLogoutUrl }),
      "backchannel.logout.session.required": "true",
      ...(logo === undefined ? {} : { logoUri: logoUri(logo) }),
    },
    protocolMappers: [
      personIdentifier("sub"),
      personIdentifier("voperson_id"),
      {
        name: "audience",
        protocol: "openid-connect",
        protocolMapper: "oidc-audience-mapper",
        config: {
          "included.client.audience": clientId,
          "id.token.claim": "false",
          "access.token.claim": "true",
          "introspection.token.claim": "true",
        },
      },
    ],
    defaultClientScopes: ["acr", "basic", "email", "web-origins"],
    optionalClientScopes: [],
    clientAuthenticatorType: "client-secret",
    secret: `\${${prefix}_CLIENT_SECRET}`,
  };
}

/** `asImported` in `tests/realm.ts` substitutes only upper-case names. */
const PREFIX = /^[A-Z][A-Z0-9_]*$/;

/** Keycloak imports an incomplete entry without an error: with no prefix, the
 *  client id is the literal `${undefined_CLIENT_ID}`. */
function brokeredApp(entry: unknown, at: number): BrokeredApp {
  const {
    prefix,
    name,
    description,
    baseUrl,
    redirectUris,
    backchannelLogoutUrl,
    logo,
  } = (entry ?? {}) as Partial<BrokeredApp>;
  const wrong = Object.entries({ prefix, name, description, baseUrl })
    .filter(([, value]) => typeof value !== "string" || value === "")
    .map(([field]) => `no ${field}`);
  if (
    !Array.isArray(redirectUris) ||
    redirectUris.length === 0 ||
    redirectUris.some((uri) => typeof uri !== "string" || uri === "")
  ) {
    wrong.push("no redirectUris");
  }
  if (backchannelLogoutUrl === "") {
    wrong.push("an empty backchannelLogoutUrl");
  } else if (
    backchannelLogoutUrl !== undefined &&
    typeof backchannelLogoutUrl !== "string"
  ) {
    wrong.push("a backchannelLogoutUrl that is not a string");
  }
  if (logo !== undefined) {
    if (typeof logo !== "string" || !LOGO_FILE.test(logo)) {
      wrong.push(
        `a logo, ${JSON.stringify(logo)}, that is not the name of an SVG or PNG file`,
      );
    } else if (!existsSync(join(LOGOS, logo))) {
      wrong.push(`a logo, "${logo}", that broker/realm/logos/ does not hold`);
    }
  }
  if (typeof prefix === "string" && prefix !== "" && !PREFIX.test(prefix)) {
    wrong.push(`a prefix, "${prefix}", that .env cannot declare a value under`);
  }
  if (wrong.length > 0) {
    throw new Error(
      `The Brokered App the base declares at ${BROKERED_APPS}[${at}] has ${wrong.join(", ")}. ` +
        "A Brokered App declares a prefix, a name, a description, a base URL and at least one redirect URI, and may declare a back-channel logout URL and a logo. derive.ts writes the rest of its client.",
    );
  }
  return {
    prefix,
    name,
    description,
    baseUrl,
    redirectUris,
    backchannelLogoutUrl,
    logo,
  } as BrokeredApp;
}

export function expandBrokeredApps(layer: Realm): Realm {
  const blocks = layer["clients"] ?? [];
  if (!Array.isArray(blocks)) {
    throw new Error(
      'A layer sets "clients" to something other than a list of clients.',
    );
  }
  const entries = layer[BROKERED_APPS];
  if (entries === undefined) return { ...layer };
  if (!Array.isArray(entries)) {
    throw new Error(
      `"${BROKERED_APPS}" is not a list of Brokered Apps. Each entry declares one application's prefix, name, description, base URL and redirect URIs.`,
    );
  }
  const expanded = { ...layer };
  delete expanded[BROKERED_APPS];
  expanded["clients"] = [
    ...entries.map((entry, at) => brokeredAppClient(brokeredApp(entry, at))),
    ...blocks,
  ];
  return expanded;
}

const IMITATION_PREFIX = "mock-identity-source-";

/** No test can sign in through the launch source itself, so nothing else
 *  notices when the two providers differ: `docs/broker/identity-sources.md`,
 *  "The Mock Identity Source". */
function checkImitations(realm: Realm): void {
  const providers = (realm["identityProviders"] ?? []) as ReadonlyArray<{
    alias: string;
    providerId: string;
  }>;
  const runsThrough = new Map(
    providers.map(({ alias, providerId }) => [alias, providerId]),
  );

  for (const { alias, providerId } of providers) {
    if (!alias.startsWith(IMITATION_PREFIX)) continue;
    const imitated = alias.slice(IMITATION_PREFIX.length);
    const theirs = runsThrough.get(imitated);
    if (theirs === undefined || theirs === providerId) continue;
    throw new Error(
      `"${alias}" imitates "${imitated}" but runs through "${providerId}" ` +
        `where "${imitated}" runs through "${theirs}". An imitation proves ` +
        "nothing about a launch source it does not share a provider with.",
    );
  }
}

/** `broker/README.md`, "A layer only adds". */
function appendLayer(field: string, base: unknown, layer: unknown): unknown[] {
  if (!Array.isArray(layer) || !Array.isArray(base)) {
    throw new Error(
      `The testing layer sets "${field}", which is not a list of entries. A layer only adds.`,
    );
  }
  const taken = new Set(base.map((entry) => keyOf(entry)));
  for (const entry of layer) {
    const key = keyOf(entry);
    if (key !== undefined && taken.has(key)) {
      throw new Error(
        `The testing layer re-declares ${field} "${key}", which the base declares. A layer only adds.`,
      );
    }
  }
  return [...base, ...layer];
}

/** Per layer, because `appendLayer` refuses a key that is in both. Nobody has
 *  checked what Keycloak does with a duplicate. */
function checkUnique(layerName: string, layer: Realm): void {
  for (const [field, entries] of Object.entries(layer)) {
    if (!Array.isArray(entries)) continue;
    const seen = new Set<string>();
    for (const entry of entries) {
      const key = keyOf(entry, KEYS);
      if (key === undefined) continue;
      if (seen.has(key)) {
        throw new Error(
          `The ${layerName} declares ${field} "${key}" twice. An entry is declared once.`,
        );
      }
      seen.add(key);
    }
  }
}

/** Without `name`: two identity providers can each have a mapper of one name. */
const KEYS = ["clientId", "alias", "username"];

/** `name` is last, because a client has one too. */
function keyOf(entry: unknown, keys = [...KEYS, "name"]): string | undefined {
  const fields = entry as Record<string, unknown>;
  const key = keys
    .map((field) => fields[field])
    .find((value) => value !== undefined && value !== null);
  return typeof key === "string" ? key : undefined;
}

function withIssuer(value: unknown, issuer: string): unknown {
  if (typeof value === "string") {
    return value.replaceAll("${MOCK_IDENTITY_SOURCE_ISSUER}", issuer);
  }
  if (Array.isArray(value)) {
    return value.map((item) => withIssuer(item, issuer));
  }
  if (typeof value === "object" && value !== null) {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        key,
        withIssuer(item, issuer),
      ]),
    );
  }
  return value;
}

/** The realm format takes a user profile only as one string:
 *  `docs/broker/registration.md`, "Names are optional". */
function userProfileComponent(profile: object) {
  return {
    "org.keycloak.userprofile.UserProfileProvider": [
      {
        providerId: "declarative-user-profile",
        subComponents: {},
        config: { "kc.user.profile.config": [JSON.stringify(profile)] },
      },
    ],
  };
}

const read = (name: string) =>
  JSON.parse(readFileSync(join(import.meta.dirname, name), "utf8"));

export function readDeclaration(): Declaration {
  return {
    base: read("base.json"),
    testing: read("testing.json"),
    userProfile: read("user-profile.json"),
    texts: readTexts(),
  };
}

if (import.meta.main) {
  const realm = derive(
    process.argv[2] ?? "",
    readDeclaration(),
    process.argv[3],
  );
  process.stdout.write(`${JSON.stringify(realm, null, 2)}\n`);
}
