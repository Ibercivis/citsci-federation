/**
 * An administrator of the Broker, reading the realm and writing to a Person
 * through the Admin API.
 *
 * Nothing configures the realm from here: the declaration is the whole of the
 * configuration (broker/README.md). This module stands in for the one actor
 * whose writes no authentication flow sees, so a case can hold what such a
 * write leaves behind. It also reads what Keycloak adds to the realm on
 * import, which the declaration does not say.
 */

import { ISSUER } from "./broker.ts";

/** The issuer with its realm path dropped, exactly as compose.yaml derives
 *  Keycloak's `--hostname`, and the realm's name read off the same string.
 *  The issuer is cut, never assembled (ADR-0001). */
const [, SITE, REALM] = /^(.*)\/realms\/([^/]+)$/.exec(ISSUER) ?? [];
if (!SITE || !REALM) {
  throw new Error(`${ISSUER} does not end in /realms/<realm>.`);
}

/** The bootstrap administrator compose.yaml declares, in the `master` realm. */
const BOOTSTRAP_ADMIN = { username: "admin", password: "admin" };

async function adminToken(): Promise<string> {
  const response = await fetch(
    `${SITE}/realms/master/protocol/openid-connect/token`,
    {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "password",
        client_id: "admin-cli",
        ...BOOTSTRAP_ADMIN,
      }).toString(),
    },
  );
  // Read as text first: the proxy answers a Broker that is restarting with a
  // page that is not JSON, and the status is what says so.
  const text = await response.text();
  if (!response.ok) {
    throw new Error(
      `The bootstrap administrator was refused: ${response.status} ${text}`,
    );
  }
  const body = JSON.parse(text) as { access_token?: string };
  if (!body.access_token) {
    throw new Error(`The token endpoint issued no access token: ${text}`);
  }
  return body.access_token;
}

async function admin(
  token: string,
  path: string,
  write?: { method: "PUT"; body: unknown },
): Promise<Response> {
  const authorization = { authorization: `Bearer ${token}` };
  const response = await fetch(`${SITE}/admin/realms/${REALM}/${path}`, {
    method: write?.method ?? "GET",
    ...(write
      ? {
          headers: { ...authorization, "content-type": "application/json" },
          body: JSON.stringify(write.body),
        }
      : { headers: authorization }),
  });
  if (!response.ok) {
    throw new Error(
      `The Admin API refused ${write?.method ?? "GET"} ${path}: ${response.status} ${await response.text()}`,
    );
  }
  return response;
}

/** Reads `path` under the realm, as the admin console does. */
export async function readAsAnAdministrator(path: string): Promise<unknown> {
  return (await admin(await adminToken(), path)).json();
}

/**
 * Writes `change` over the Person holding `address`, the way the admin
 * console's Save does: the whole representation read, changed and put back.
 */
export async function writeAsAnAdministrator(
  address: string,
  change: Record<string, unknown>,
): Promise<void> {
  const token = await adminToken();
  const found = (await (
    await admin(token, `users?email=${encodeURIComponent(address)}&exact=true`)
  ).json()) as Array<Record<string, unknown>>;
  const [person, ...others] = found;
  if (!person || others.length > 0) {
    throw new Error(`${found.length} Persons hold ${address}, not one.`);
  }
  await admin(token, `users/${String(person.id)}`, {
    method: "PUT",
    body: { ...person, ...change },
  });
}
