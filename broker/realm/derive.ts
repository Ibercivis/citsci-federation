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
 * `user-profile.json` becomes the realm's user profile. In `testing`, the Mock
 * Identity Source's issuer is written into the layer here, so the build fails
 * without it rather than importing endpoints with nothing in front of them.
 * What comes out is never written into this repository, so there is nothing to
 * edit by hand. `broker/README.md` says which layer an addition belongs in.
 *
 * It is also the last place a broken realm can be stopped cheaply, which is
 * what the refusals here and in `flows.ts` are for: afterwards the only reader
 * is Keycloak's import, which says nothing about most of them.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { checkFlows } from "./flows.ts";

export type Realm = Record<string, unknown>;

export interface Declaration {
  base: Realm;
  testing: Realm;
  userProfile: object;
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
  const realm: Realm = { ...declaration.base };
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
    for (const [field, entries] of Object.entries(layer)) {
      realm[field] = appendLayer(field, realm[field] ?? [], entries);
    }
  }
  checkFlows(realm);
  checkImitations(realm);
  realm["components"] = userProfileComponent(declaration.userProfile);
  return realm;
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

/** The base's entries with the layer's after them, refusing what "A layer
 *  only adds" in `broker/README.md` rules out. */
function appendLayer(field: string, base: unknown, layer: unknown): unknown[] {
  if (!Array.isArray(layer) || !Array.isArray(base)) {
    throw new Error(
      `The testing layer sets "${field}", which is not a list of entries. A layer only adds.`,
    );
  }
  const taken = new Set(base.map(keyOf));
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

/** The field an entry of the realm is known by, whichever kind it is. `name`
 *  comes last: a client carries one too, but is known by its `clientId`. */
function keyOf(entry: unknown): string | undefined {
  const fields = entry as Record<string, unknown>;
  const key =
    fields["clientId"] ??
    fields["alias"] ??
    fields["username"] ??
    fields["name"];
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
