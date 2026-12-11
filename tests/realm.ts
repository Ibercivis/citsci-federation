/**
 * The realm as the tests read it: derived from `broker/realm/` for this
 * stack's BROKER_MODE, by the same step that derives the realm the Broker
 * imports. A case that needs to know what the Broker was told reads it from
 * here, so the two cannot disagree about it.
 *
 * This is the only module that knows the realm's shape. A case asks for a fact
 * by name; where Keycloak keeps it is this file's business, and an upgrade that
 * moves it is one file to change.
 *
 * Every reader below throws rather than returning nothing. A fact the realm
 * does not declare would otherwise arrive as `undefined` and be asserted
 * against — `toContain("")`, which every page satisfies — so the cases would
 * pass in silence precisely when the realm had moved under them.
 */

import {
  derive,
  expandBrokeredApps,
  readDeclaration,
} from "../broker/realm/derive.ts";
import { configured } from "./broker.ts";
import type { Client } from "./clients.ts";

/** The parts of the realm the readers below look at. */
interface ImportedRealm {
  identityProviders?: ReadonlyArray<RealmProvider>;
  clients?: ReadonlyArray<Partial<DeclaredClient>>;
}

/** One `identityProviders` entry, as the realm holds it. */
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

/** An Identity Source as the Broker was told about it. */
export interface DeclaredSource {
  /** The name a Person reads on the Broker's sign-in page. */
  name: string;
  /** Whether the Broker takes this source's word on an address. One decision
   *  about one operator, so the realm sets it per source and never globally. */
  affirmsAddresses: boolean;
  /** The scope the Broker asks this source for. It decides which claims the
   *  source puts in its ID token, so a case about those reads it here. */
  asksFor: string;
}

/**
 * The provider the realm declares under an alias. Every reader below starts
 * here, so each of them refuses an undeclared alias in the same words.
 *
 * An alias with no provider behind it is a sign-in no Person can start, which
 * is why it is an error here rather than a case failing somewhere further on.
 * It is also not a fact about whatever the caller went on to read: a reader
 * that reached through this for a `config` entry would report a source that
 * lost it, which is a different source and a different repair.
 */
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

/** What the realm says about one Identity Source, by its alias. */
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

/**
 * What the realm says a source's credentials are, by its alias, word for word
 * and before Keycloak substitutes anything.
 *
 * Unsubstituted on purpose: a case about a real secret is asking what the
 * tracked file says, not what this machine happens to hold.
 */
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

/** One client as its layer declares it, word for word. A field the layer
 *  leaves out reads as empty here, the way Keycloak would import it. */
export interface DeclaredClient {
  clientId: string;
  name: string;
  description: string;
  /** Where Keycloak's own pages send a Person back to the application
   *  (`issue #257`). Not a redirect target: it is read by those pages and by
   *  nothing that decides where a code may be sent. */
  baseUrl: string;
  redirectUris: ReadonlyArray<string>;
}

/** The two layers a client can be declared in, by the names
 *  `broker/README.md` calls them. */
export type Layer = "base" | "testing";

/**
 * The clients one layer declares, with each Brokered App it declares expanded
 * into the client it is registered as.
 *
 * Derived rather than read off the layer file, because the base declares a
 * Brokered App as five values and `derive.ts` writes the client. A case that
 * read the file would see no clients there at all, and the ones it is about
 * would go unchecked in silence.
 *
 * Per layer rather than off the realm this stack derived, because a case about
 * a layer is asking what that layer declares, whatever `BROKER_MODE` is.
 * Deriving is what merges the two, so the derived realm can no longer say
 * which of them a client came from, and in `production` it holds none of the
 * testing layer's.
 */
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

/**
 * Every client this Broker was built with, in declaration order.
 *
 * A different question from `declaredClients` above, which answers what one
 * layer declares whatever the mode is. This one answers what the Broker a case
 * is driving actually holds, so a case that walks it is asking for clients it
 * can reach: a testing-layer stand-in is not in a `production` Broker, and
 * walking one there would ask about a client it has never heard of.
 *
 * Which layers a mode is built from stays `derive.ts`'s to know, which is why
 * this reads the derived realm rather than composing the layers itself.
 *
 * The stand-ins come back beside the applications. What a client is a stand-in
 * for is `tests/clients.ts`'s business, not this reader's.
 *
 * Substituted, because a Brokered App's client is declared as references and a
 * case driving one asks the Broker for it by the id it was imported under, at
 * the address it was imported with. Raw, the id names a client the Broker has
 * never heard of and the address is not a URL at all.
 */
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

/** A Brokered App's client as a case drives it, and the base URL its sign-out
 *  returns to. */
export interface DrivenBrokeredApp {
  name: string;
  client: Client;
  home: string;
}

/**
 * Each client the base declares, as the Broker imported it and with its
 * secret, for a case that signs a Person in through an application's own
 * registration rather than through a stand-in.
 *
 * The base only, because those clients are the applications themselves. The
 * secret is substituted like the rest: the base references it, and a case
 * redeeming a code with the reference would be refused as a stranger. A
 * trailing `*` in a redirect URI is a pattern, so any path under it will do
 * as the callback.
 */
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
        redirectUri: asImported(redirectUri).replace(/\*$/, "callback"),
      },
      home: asImported(declared.baseUrl ?? ""),
    };
  });
}

/**
 * One of the declaration's strings as Keycloak imported it: every `${NAME}`
 * replaced by the value this stack declares for that name.
 *
 * A layer file references a Brokered App's client id, address and secret
 * rather than spelling them, because `.env` declares each one once and the
 * application's own container is handed the same line (ADR-0001). Keycloak
 * substitutes them while importing the realm, so a case that looks for one of
 * those entries has to substitute them too — otherwise it looks for a client
 * literally called `${LOSTATNIGHT_CLIENT_ID}`, which the Broker has never
 * heard of, and reads its absence as the entry missing.
 *
 * An unset name throws here, as everywhere else this stack reads its
 * configuration: the Broker would have imported the literal instead.
 */
export function asImported(text: string): string {
  return text.replaceAll(
    /\$\{(?<name>[A-Z_][A-Z0-9_]*)\}/g,
    (_match, name: string) => configured(name),
  );
}

/** Every name a text references as `${NAME}` or `${NAME:default}`, each once. */
export function referencedNames(text: string): ReadonlyArray<string> {
  return [
    ...new Set(
      [...text.matchAll(/\$\{([A-Z_][A-Z0-9_]*)(?::[^}]*)?\}/g)].map(
        (match) => match[1] ?? "",
      ),
    ),
  ];
}

/** Every name any of the texts references, each once. */
function namesIn(
  texts: ReadonlyArray<string | undefined>,
): ReadonlyArray<string> {
  return [...new Set(texts.flatMap((text) => referencedNames(text ?? "")))];
}

/** The names the base's clients are read under, sorted by what each carries. */
export interface ClientNames {
  ids: ReadonlyArray<string>;
  secrets: ReadonlyArray<string>;
  /** Read from the base address and the redirect URIs alike. */
  addresses: ReadonlyArray<string>;
}

/**
 * The names every client the base declares is read under, from the clients
 * `derive.ts` writes rather than from the prefixes, so the mapping from a
 * prefix to its names stays `derive.ts`'s alone.
 *
 * The base only: it is the one layer every mode imports, and the testing
 * layer's stand-ins are never deployed.
 */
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
