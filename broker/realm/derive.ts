/**
 * The one step between the Broker's declaration and what Keycloak imports.
 *
 * Keycloak imports one complete realm per file and cannot layer two, so the
 * layering happens here, inside the image build (`broker/Dockerfile`):
 *
 *   node derive.ts <testing|production|demo> \
 *     <MOCK_IDENTITY_SOURCE_ISSUER> > realm-citsci.json
 *
 * `base.json` is the whole Broker anywhere it runs. `testing.json` only adds
 * to it, and only in `testing`: `production` and `demo` import the base alone,
 * and differ only in the services compose.yaml starts beside it.
 * `user-profile.json` becomes the realm's user profile, and the files in
 * `texts/` its `localizationTexts`. In `testing`, the Mock Identity Source's
 * issuer is written into the layer here, so the build fails without it rather
 * than importing endpoints with nothing in front of them.
 * Each Brokered App the base declares becomes a client here, from the values
 * that differ between them. What comes out is never written into this
 * repository, so there is nothing to edit by hand. `broker/README.md` says
 * which layer an addition belongs in.
 *
 * It is also the last place a broken realm can be stopped cheaply, which is
 * what the refusals here and in `flows.ts` are for: afterwards the only reader
 * is Keycloak's import, which says nothing about most of them.
 */

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { checkFlows } from "./flows.ts";
import { type Texts, readTexts } from "./texts.ts";

export type Realm = Record<string, unknown>;

export interface Declaration {
  base: Realm;
  testing: Realm;
  userProfile: object;
  texts: Texts;
}

/** The three ways the Broker runs. Anything else is refused, so a typo cannot
 *  quietly build the base alone. */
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

/** The field the base declares its Brokered Apps under. It is not part of the
 *  realm format, so a layer holding it never reaches Keycloak. */
const BROKERED_APPS = "brokeredApps";

/**
 * What one Brokered App's client does not share with the others.
 *
 * Everything else about those clients is identical, so it is written once
 * below rather than once per application. `name` and `description` are the
 * consent screen's, and `broker/README.md` says why a client exists per
 * application at all.
 */
interface BrokeredApp {
  /** The name `.env` declares this application's three values under. The
   *  client's id, its secret and the audience of its tokens are all this
   *  prefix, so the realm references each one rather than spelling it. */
  prefix: string;
  name: string;
  /** Verbatim, never composed. CitSciSort's says it is outside the Brokered
   *  Composition (ADR-0009), which is a different sentence and not this one
   *  with another repository in it. */
  description: string;
  /** Where Keycloak's own pages send a Person back to the application, and
   *  the only place they look for it (`issue #257`). Verbatim for the same
   *  reason as the URIs below: LostAtNight and the Observatorio are served at
   *  their own address where the others have a web app in front of the API,
   *  so the name of the variable does not follow from the prefix. */
  baseUrl: string;
  /** Verbatim, never composed. Each is one exact address the application
   *  receives its code at: a page on LostAtNight's or the Observatorio's own
   *  address, a page on the web app in front of the others' API, or a mobile
   *  app's custom scheme. Neither the path nor the name of the variable
   *  follows from the prefix. Never a pattern: `broker/README.md` says why. */
  redirectUris: ReadonlyArray<string>;
  /** Where the Broker POSTs a logout token when the Person's Broker session
   *  ends (ADR-0025, half 2, which is not built). Optional: an entry declares
   *  it once its application serves the endpoint, and until then the Broker
   *  POSTs nothing. */
  backchannelLogoutUrl?: string;
  /** A file in `logos/`. The client's `logoUri` holds the file as a `data:`
   *  URI, so the sign-in page and the grant screen load no image from
   *  another origin. Optional: without one, the sign-in page shows the name
   *  alone. */
  logo?: string;
}

/** Where an entry's `logo` names a file. */
const LOGOS = join(import.meta.dirname, "logos");

const LOGO_FILE = /^[a-z0-9-]+\.(svg|png)$/;

const LOGO_TYPES: Readonly<Record<string, string>> = {
  svg: "image/svg+xml",
  png: "image/png",
};

const logoUri = (logo: string): string =>
  `data:${LOGO_TYPES[logo.split(".").pop() ?? ""]};base64,${readFileSync(join(LOGOS, logo)).toString("base64")}`;

/** A Person Identifier mapper, which puts the same value in `sub` and in
 *  `voperson_id`. On each client rather than in a shared scope, for the reason
 *  `broker/README.md` gives. */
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

/** The client one Brokered App is registered as: confidential, code flow with
 *  PKCE, consent required, and the audience of its own tokens and no others.
 *  Its sign-out settings are ADR-0025's, and `broker/README.md` says why. */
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

/** What `.env` can declare a value under, and what `asImported` in
 *  `tests/realm.ts` can see. A prefix outside it would be substituted by
 *  nobody. */
const PREFIX = /^[A-Z][A-Z0-9_]*$/;

/**
 * One entry, read as a Brokered App or refused.
 *
 * Refused here because an incomplete entry imports cleanly. Keycloak takes
 * `${undefined_CLIENT_ID}` as a client id and starts, and the application it
 * was added for then meets `invalid_client` on a page of its own, which names
 * neither this file nor the field that was left out. An unvalued `${NAME}`
 * surviving the import is the signature of a missing variable in `.env`; this
 * would be the same string with no variable behind it anywhere.
 */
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

/**
 * A layer with each Brokered App it declares turned into a client, in front of
 * any client it declares as a block, and without the field they came from.
 *
 * Applied to the base before the testing layer is appended, so the base's
 * client ids are in `realm` by the time `appendLayer` builds the set it
 * refuses a re-declaration against.
 */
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

/** The prefix every Mock Identity Source alias carries. What follows it names
 *  the launch source the imitation stands in for, where it imitates one. */
const IMITATION_PREFIX = "mock-identity-source-";

/**
 * An imitation runs through the provider of the source it imitates.
 *
 * `mock-identity-source-github` imitates `github`, and the GitHub cases reach
 * that provider only through the imitation: no test can sign in through the
 * launch source itself, which needs a real account. The shared `providerId` is
 * the whole of what carries those cases onto the button a Person presses.
 *
 * Refused here because nothing downstream would say anything. Split the two
 * ids and Keycloak imports two working sources, each passing its own cases,
 * while the button goes back to stock Keycloak — which is what issue #145
 * closed and issue #225 found reopened.
 */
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

/** The base's entries with the layer's after them, refusing what
 *  `broker/README.md`, "A layer only adds", rules out. */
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

/**
 * No list in the layer holds two entries with one `clientId`, `alias` or
 * `username`.
 *
 * Checked per layer, since `appendLayer` already refuses a key in both. What
 * Keycloak's import makes of a duplicate was never checked, and at best it
 * says so at start-up, after the build.
 */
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

/** The fields an entry is known by, the most specific first. `name` is not
 *  among them: an identity provider's mappers are known by one, and two
 *  providers may each have a mapper of the same name. */
const KEYS = ["clientId", "alias", "username"];

/** The field an entry of the realm is known by, whichever kind it is. `name`
 *  comes last: a client carries one too, but is known by its `clientId`. */
function keyOf(entry: unknown, keys = [...KEYS, "name"]): string | undefined {
  const fields = entry as Record<string, unknown>;
  const key = keys
    .map((field) => fields[field])
    .find((value) => value !== undefined && value !== null);
  return typeof key === "string" ? key : undefined;
}

/** Every `${MOCK_IDENTITY_SOURCE_ISSUER}` in the layer's strings, replaced
 *  by the issuer. */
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

/**
 * The realm format has no field of its own for a user profile. It takes one
 * only as a component whose value is the whole profile as a single string,
 * which nobody can review in a diff. So the profile is kept readable in
 * `user-profile.json`, and the string is made here.
 */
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

/** The declaration as this directory holds it. */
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
