/** The Broker's administrator, through the Admin API. What it may do:
 *  `broker/README.md`, "The realm is applied from the declaration". */

import { ISSUER } from "./broker.ts";

/** Cut from the issuer as compose.yaml cuts Keycloak's `--hostname`, never
 *  assembled (ADR-0002). */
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

export async function readAsAnAdministrator(path: string): Promise<unknown> {
  return (await admin(await adminToken(), path)).json();
}

async function thePersonHolding(
  token: string,
  address: string,
): Promise<Record<string, unknown>> {
  const found = (await (
    await admin(token, `users?email=${encodeURIComponent(address)}&exact=true`)
  ).json()) as Array<Record<string, unknown>>;
  const [person, ...others] = found;
  if (!person || others.length > 0) {
    throw new Error(`${found.length} Persons hold ${address}, not one.`);
  }
  return person;
}

/** As the admin console's Save does: the whole representation read, changed
 *  and put back. */
export async function writeAsAnAdministrator(
  address: string,
  change: Record<string, unknown>,
): Promise<void> {
  const token = await adminToken();
  const person = await thePersonHolding(token, address);
  await admin(token, `users/${String(person.id)}`, {
    method: "PUT",
    body: { ...person, ...change },
  });
}

export async function mailAsAnAdministrator(address: string): Promise<void> {
  const token = await adminToken();
  const person = await thePersonHolding(token, address);
  await admin(token, `users/${String(person.id)}/execute-actions-email`, {
    method: "PUT",
    body: ["UPDATE_PASSWORD"],
  });
}
