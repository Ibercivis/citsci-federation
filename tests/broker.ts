/** A Brokered App may know two things about the Broker: a discovery URL and a
 *  client id. The issuer is read from configuration (ADR-0001). */

import { existsSync } from "node:fs";
import { join } from "node:path";

const ENV_FILE = join(import.meta.dirname, "..", ".env");

/** Used whole: never assembled from a hostname and a realm, never stored
 *  (ADR-0001). */
export const ISSUER = configured("BROKER_ISSUER");

/**
 * The Person Identifier (ADR-0002). Any UUID version: asserting one would turn
 * a Keycloak upgrade into a false alarm. Written out, not read from the
 * realm's `person.identifier.scope`, so that a realm that scopes it wrongly
 * fails here.
 */
export const PERSON_IDENTIFIER =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}@ibercivis\.es$/;

/** From the environment, else from `.env`. No default: a guessed issuer is
 *  the one thing a Brokered App cannot be lied to about (ADR-0001). */
export function configured(name: string): string {
  // The released runner has no `.env`: its compose file sets every name.
  if (!process.env[name] && existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE);
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `No ${name} in the environment and none declared in ${ENV_FILE}.`,
    );
  }
  return value;
}

export const DISCOVERY_URL = `${ISSUER}/.well-known/openid-configuration`;

export interface Discovery {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  jwks_uri: string;
  userinfo_endpoint: string;
  introspection_endpoint: string;
  end_session_endpoint: string;
}

const NOT_RUNNING = [
  `The Broker is not answering at ${ISSUER}.`,
  "Start it with:  pnpm broker:up",
  "This suite never skips when the Broker is down: a silent skip reports",
  "green for behaviour that was never exercised.",
].join("\n");

export async function fetchDiscovery(): Promise<Discovery> {
  let response: Response;
  try {
    response = await fetch(DISCOVERY_URL);
  } catch (cause) {
    throw new Error(NOT_RUNNING, { cause });
  }
  if (!response.ok) {
    throw new Error(
      `${NOT_RUNNING}\n\nIt answered HTTP ${response.status} at ${DISCOVERY_URL}.\n` +
        "A 404 here usually means BROKER_ISSUER names a realm this " +
        "repository does not declare.",
    );
  }
  return (await response.json()) as Discovery;
}
