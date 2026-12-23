/**
 * The clients the realm registers. With the discovery URL, this is the whole
 * of what a Brokered App may know about the Broker.
 *
 * A **client** here is the registration the Broker knows an application by,
 * never the application itself: the glossary keeps "Brokered App" for that,
 * and these constants are named for the registration so the two do not blur.
 *
 * Two of them, because the Broker has to serve both shapes a Brokered App
 * comes in: a single-page application that cannot hold a secret, and a
 * server-rendered backend that can. They are stand-ins, declared in the
 * realm's testing layer, and they stay: the applications of the Brokered
 * Composition register clients of their own in the base layer, with their own
 * addresses, and nothing here reads those — a case that drove a real
 * application would be testing that application rather than the Broker.
 */

import { ISSUER } from "./broker.ts";

/** A client as registered in the realm. Confidential clients carry a secret. */
export interface Client {
  id: string;
  /** The name the realm gives it, which is the name a Person is shown when
   *  the Broker asks them to consent. */
  name: string;
  secret?: string;
  redirectUri: string;
}

/** The public shape: a browser application, with PKCE S256 and no secret. */
export const PUBLIC_CLIENT: Client = {
  id: "brokered-app-public",
  name: "Brokered App (public)",
  redirectUri: "http://localhost:3000/auth/callback",
};

/** The confidential shape: a server-rendered backend holding a secret. The
 *  callback is the shape django-allauth serves, which is what the Django
 *  applications in the composition use. */
export const CONFIDENTIAL_CLIENT: Client = {
  id: "brokered-app-confidential",
  name: "Brokered App (confidential)",
  secret: "brokered-app-confidential-development-secret",
  redirectUri: "http://localhost:8000/accounts/oidc/broker/login/callback/",
};

/** The public and the confidential client, for cases that hold for both. */
export const CLIENT_TYPES: ReadonlyArray<[string, Client]> = [
  ["public", PUBLIC_CLIENT],
  ["confidential", CONFIDENTIAL_CLIENT],
];

/**
 * Not a Brokered App: a client registered carelessly on purpose, with no PKCE
 * method and the implicit flow switched on. The unsafe-request and nonce
 * refusals in `hardening.test.ts` run against it. It is the only client there
 * whose refusals come from the realm's policy, not from its own settings.
 * Drop it from those cases and nothing shows the policy works.
 *
 * It is declared in the testing layer, `broker/realm/testing.json`, so a
 * Broker built for `production` does not have it.
 */
export const MISCONFIGURED_CLIENT: Client = {
  id: "misconfigured-client",
  name: "Misconfigured client",
  redirectUri: "http://localhost:3001/auth/callback",
};

/**
 * Not a Brokered App: a client whose tokens expire seconds after they are
 * issued, so a case can hold an expired ID token without waiting out the
 * realm's five minutes. A Person signs out long after their ID token expired,
 * and `sign-out.test.ts` uses this client to ask whether the Broker still
 * takes that token as `id_token_hint` (ADR-0025).
 *
 * Every other client keeps the realm's lifespan: a case that verifies a token
 * a moment after receiving it would fail on a client like this one.
 */
export const EXPIRING_CLIENT: Client = {
  id: "expiring-client",
  name: "Expiring client",
  redirectUri: "http://localhost:3002/auth/callback",
};

/**
 * Not a Brokered App: a client with no name and no logo. Every other client
 * declares a name, so this one is the only case of the sign-in page that has
 * no application to show (`theme.test.ts`).
 */
export const NAMELESS_CLIENT: Client = {
  id: "nameless-client",
  name: "",
  redirectUri: "http://localhost:3004/auth/callback",
};

/**
 * Not a Brokered App: the Conformance Suite's own client, the second party of
 * every crossing it checks (ADR-0029). The suite signs in through it in the
 * candidate's browser, and reads the Person Identifier from the ID token the
 * Broker gives it. A candidate never signs in through it: if the two shared a
 * client, nothing would be crossed.
 *
 * Its address is served by the suite itself, on the host's loopback, while a
 * candidate is checked (`tests/e2e/suite-client.ts`). So the client works
 * against any Broker the suite is pointed at.
 *
 * It is declared in the testing layer, so a Broker built for `production` or
 * `demo` does not have it.
 */
export const CONFORMANCE_SUITE_CLIENT: Client = {
  id: "conformance-suite",
  name: "Conformance Suite",
  redirectUri: "http://localhost:3003/callback",
};

/** The testing layer's clients whose settings differ in what a request may
 *  ask for, for the refusals that must hold whatever a client's own settings
 *  say. The expiring client differs only in a lifespan. Every client the realm
 *  registers, the Brokered Apps' among them, is `registeredClients()` in
 *  `realm.ts`. */
export const EVERY_REGISTERED_CLIENT: ReadonlyArray<[string, Client]> = [
  ...CLIENT_TYPES,
  ["misconfigured", MISCONFIGURED_CLIENT],
];

/**
 * Not a Brokered App: the Account Console, the one page of the Broker's own a
 * Person uses on purpose (ADR-0005). Keycloak registers it in every realm, so
 * it is named here and not in the realm file.
 */
export const ACCOUNT_CONSOLE: Client = {
  id: "account-console",
  name: "Account Console",
  redirectUri: `${ISSUER}/account/`,
};

/** The one Identity the testing layer declares, so a flow has someone to
 *  authenticate. */
export const DEMO_IDENTITY = {
  username: "demo",
  password: "demo-password",
  email: "demo@example.org",
} as const;
