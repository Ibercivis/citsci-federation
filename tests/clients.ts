/**
 * Except for the Account Console, these are stand-ins from the realm's testing
 * layer. A case that drives a real application tests that application, not the
 * Broker.
 */

import { ISSUER } from "./broker.ts";

export interface Client {
  id: string;
  name: string;
  secret?: string;
  redirectUri: string;
}

export const PUBLIC_CLIENT: Client = {
  id: "brokered-app-public",
  name: "Brokered App (public)",
  redirectUri: "http://localhost:3000/auth/callback",
};

export const CONFIDENTIAL_CLIENT: Client = {
  id: "brokered-app-confidential",
  name: "Brokered App (confidential)",
  secret: "brokered-app-confidential-development-secret",
  redirectUri: "http://localhost:8000/accounts/oidc/broker/login/callback/",
};

export const CLIENT_TYPES: ReadonlyArray<[string, Client]> = [
  ["public", PUBLIC_CLIENT],
  ["confidential", CONFIDENTIAL_CLIENT],
];

/** Its own settings allow the implicit flow and a request with no PKCE. So its
 *  cases show that the realm's policy refuses them. */
export const MISCONFIGURED_CLIENT: Client = {
  id: "misconfigured-client",
  name: "Misconfigured client",
  redirectUri: "http://localhost:3001/auth/callback",
};

/** For `sign-out.test.ts` alone: its tokens expire after a few seconds, which
 *  can be before another case verifies them. */
export const EXPIRING_CLIENT: Client = {
  id: "expiring-client",
  name: "Expiring client",
  redirectUri: "http://localhost:3002/auth/callback",
};

/** With no name and no logo, so its sign-in page has no application to show. */
export const NAMELESS_CLIENT: Client = {
  id: "nameless-client",
  name: "",
  redirectUri: "http://localhost:3004/auth/callback",
};

/** The other party of each crossing the Conformance Suite checks (ADR-0029).
 *  `tests/e2e/suite-client.ts` serves its address. */
export const CONFORMANCE_SUITE_CLIENT: Client = {
  id: "conformance-suite",
  name: "Conformance Suite",
  redirectUri: "http://localhost:3003/callback",
};

/**
 * The two generic candidate clients: an application that is not yet
 * integrated signs in through one of them while it runs the suite in its own
 * CI. Not stand-ins: their settings are a Brokered App's, which
 * `candidate-clients.test.ts` checks. The candidate gives the addresses when
 * it runs the suite, and these are the defaults, which nothing serves.
 */
export const CANDIDATE_CONFIDENTIAL_CLIENT: Client = {
  id: "candidate-confidential",
  name: "Candidate (confidential)",
  secret: "candidate-confidential-development-secret",
  redirectUri: "http://localhost:3005/callback",
};

export const CANDIDATE_PUBLIC_CLIENT: Client = {
  id: "candidate-public",
  name: "Candidate (public)",
  redirectUri: "http://localhost:3005/callback",
};

export const CANDIDATE_CLIENTS: ReadonlyArray<[string, Client]> = [
  ["generic confidential candidate", CANDIDATE_CONFIDENTIAL_CLIENT],
  ["generic public candidate", CANDIDATE_PUBLIC_CLIENT],
];

/** The other stand-ins have the same request settings as `PUBLIC_CLIENT`, so
 *  they would add no case. */
export const CLIENTS_SENDING_UNSAFE_REQUESTS: ReadonlyArray<[string, Client]> =
  [...CLIENT_TYPES, ["misconfigured", MISCONFIGURED_CLIENT]];

/** Keycloak registers it in every realm, so the realm file does not declare it
 *  (ADR-0005). */
export const ACCOUNT_CONSOLE: Client = {
  id: "account-console",
  name: "Account Console",
  redirectUri: `${ISSUER}/account/`,
};

export const DEMO_IDENTITY = {
  username: "demo",
  password: "demo-password",
  email: "demo@example.org",
} as const;
