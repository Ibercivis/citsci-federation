/**
 * The realm as the tests read it, derived by the step that derives the realm
 * the Broker imports. Each reader throws rather than returning `undefined`: a
 * case would assert `toContain("")`, which every page satisfies.
 */
import {
  derive,
  expandBrokeredApps,
  readDeclaration,
} from "../broker/realm/derive.ts";
import { configured } from "./broker.ts";
import type { Client } from "./clients.ts";

interface ImportedRealm {
  identityProviders?: ReadonlyArray<RealmProvider>;
  clients?: ReadonlyArray<Partial<DeclaredClient>>;
}

interface RealmProvider {
  alias: string;
  displayName: string;
  trustEmail: boolean;
  config?: Record<string, string>;
}

const MODE = configured("BROKER_MODE");
const declaration = readDeclaration();
const realm = derive(
  MODE,
  declaration,
  MODE === "testing" ? configured("MOCK_IDENTITY_SOURCE_ISSUER") : "",
) as ImportedRealm;

export interface DeclaredSource {
  name: string;
  affirmsAddresses: boolean;
  asksFor: string;
}

function declaredProvider(alias: string): RealmProvider {
  const provider = realm.identityProviders?.find(
    (candidate) => candidate.alias === alias,
  );
  if (!provider) {
    throw new Error(
      `The realm declares no Identity Source under ${alias}: either that ` +
        "alias moved, or the source was never added to the realm.",
    );
  }
  return provider;
}

export function declaredSource(alias: string): DeclaredSource {
  const provider = declaredProvider(alias);
  const asksFor = provider.config?.defaultScope;
  if (!asksFor) {
    throw new Error(
      `The realm asks ${alias} for no scope at all. What that source then ` +
        "sends is Keycloak's default, not a decision anybody here made.",
    );
  }
  return {
    name: provider.displayName,
    affirmsAddresses: provider.trustEmail,
    asksFor,
  };
}

/** What the tracked file says, not what this machine has. */
export function declaredCredentials(alias: string): {
  clientId: string;
  clientSecret: string;
} {
  const { clientId, clientSecret } = declaredProvider(alias).config ?? {};
  if (!clientId || !clientSecret) {
    throw new Error(
      `The realm gives ${alias} no clientId and clientSecret: either the ` +
        "source lost its credentials, or Keycloak moved where they live.",
    );
  }
  return { clientId, clientSecret };
}

/** The text the realm gives a page or a mail, in the locale the cases read. */
export function declaredText(key: string): string {
  const text = declaration.texts["en"]?.[key];
  if (!text) {
    throw new Error(
      `The realm has no English text under ${key}: its file in ` +
        "broker/realm/texts/en/ was renamed, removed or emptied.",
    );
  }
  return text;
}

export interface DeclaredClient {
  clientId: string;
  name: string;
  description: string;
  /** Where Keycloak's own pages send a Person back (`issue #257`). */
  baseUrl: string;
  redirectUris: ReadonlyArray<string>;
}

/** The two layers of `broker/README.md`. */
export type Layer = "base" | "testing";

/** Per layer, because the derived realm cannot say which layer a client came
 *  from. */
export function declaredClients(layer: Layer): ReadonlyArray<DeclaredClient> {
  const clients = expandBrokeredApps(
    layer === "base" ? declaration.base : declaration.testing,
  )["clients"] as ReadonlyArray<Partial<DeclaredClient>> | undefined;

  return (clients ?? []).map((client) => ({
    clientId: client.clientId ?? "",
    name: client.name ?? "",
    description: client.description ?? "",
    baseUrl: client.baseUrl ?? "",
    redirectUris: client.redirectUris ?? [],
  }));
}

/** As Keycloak imported them. Unlike `declaredClients`, only the clients this
 *  Broker has: a `production` Broker has none from the testing layer. */
export function registeredClients(): ReadonlyArray<DeclaredClient> {
  return (realm.clients ?? []).map((client) => {
    const clientId = client.clientId ?? "";
    if (!client.redirectUris?.length) {
      throw new Error(
        `The realm gives ${clientId} no redirect URI, so nothing it asks for ` +
          "can be granted. Either the client lost it, or Keycloak moved where " +
          "it lives.",
      );
    }
    if (!client.baseUrl) {
      throw new Error(
        `The realm gives ${clientId} no base address, so Keycloak's own pages ` +
          "have nowhere to send a Person back to (`issue #257`). Either the " +
          "client lost it, or Keycloak moved where it lives.",
      );
    }
    return {
      clientId: asImported(clientId),
      name: client.name ?? "",
      description: client.description ?? "",
      baseUrl: asImported(client.baseUrl),
      redirectUris: client.redirectUris.map(asImported),
    };
  });
}

export interface DrivenBrokeredApp {
  name: string;
  client: Client;
  /** The base URL its sign-out returns to. */
  home: string;
}

/** For a case that signs in through an application's own client, not through a
 *  stand-in. */
export function brokeredAppsAsClients(): ReadonlyArray<DrivenBrokeredApp> {
  const clients = (expandBrokeredApps(declaration.base)["clients"] ??
    []) as ReadonlyArray<Partial<DeclaredClient> & { secret?: string }>;
  return clients.map((declared) => {
    const clientId = asImported(declared.clientId ?? "");
    const name = declared.name ?? "";
    const [redirectUri] = declared.redirectUris ?? [];
    if (!redirectUri) {
      throw new Error(
        `The base declares ${clientId} with no redirect URI, so no case can ` +
          "sign a Person in through it: the Broker refuses an empty one. Look " +
          "at its entry in broker/realm/base.json.",
      );
    }
    return {
      name,
      client: {
        id: clientId,
        name,
        ...(declared.secret === undefined
          ? {}
          : { secret: asImported(declared.secret) }),
        redirectUri: asImported(redirectUri),
      },
      home: asImported(declared.baseUrl ?? ""),
    };
  });
}

/**
 * A declaration string with each `${NAME}` replaced, as Keycloak replaces it on
 * import. An unset name throws, because Keycloak would import the literal. The
 * default in `${NAME:default}` is only for an unset name: a name set to nothing
 * is imported as nothing.
 */
export function asImported(text: string): string {
  return text.replaceAll(
    /\$\{(?<name>[A-Z_][A-Z0-9_]*)(?::(?<fallback>[^}]*))?\}/g,
    (_match, name: string, fallback: string | undefined) =>
      fallback === undefined
        ? configured(name)
        : (process.env[name] ?? fallback),
  );
}

export function referencedNames(text: string): ReadonlyArray<string> {
  return [
    ...new Set(
      [...text.matchAll(/\$\{([A-Z_][A-Z0-9_]*)(?::[^}]*)?\}/g)].map(
        (match) => match[1] ?? "",
      ),
    ),
  ];
}

function namesIn(
  texts: ReadonlyArray<string | undefined>,
): ReadonlyArray<string> {
  return [...new Set(texts.flatMap((text) => referencedNames(text ?? "")))];
}

export interface ClientNames {
  ids: ReadonlyArray<string>;
  secrets: ReadonlyArray<string>;
  addresses: ReadonlyArray<string>;
}

/** Read from the clients `derive.ts` writes, so that only it maps a prefix to
 *  its names. The base only: nobody deploys the testing layer. */
export function clientNames(): ClientNames {
  const clients = (expandBrokeredApps(declaration.base)["clients"] ??
    []) as ReadonlyArray<{
    clientId?: string;
    secret?: string;
    baseUrl?: string;
    redirectUris?: ReadonlyArray<string>;
  }>;
  return {
    ids: namesIn(clients.map((client) => client.clientId)),
    secrets: namesIn(clients.map((client) => client.secret)),
    addresses: namesIn(
      clients.flatMap((client) => [
        client.baseUrl,
        ...(client.redirectUris ?? []),
      ]),
    ),
  };
}
