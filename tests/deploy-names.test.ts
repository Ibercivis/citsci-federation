import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { describe, expect, it } from "vitest";
import { clientNames } from "./realm.ts";

/**
 * The deploy's copies of the names in `docs/broker/clients.md`, "And one client
 * per Brokered App". `deploy/deploy.sh` refuses a development secret, which is
 * public, only for the names in its lists.
 *
 * Containment, not equality: every list also has names no client is read under.
 */

const ROOT = new URL("../", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, ROOT), "utf8");

const names = clientNames();

function deployList(list: string): ReadonlyArray<string> {
  const value = new RegExp(`^${list}="([^"]*)"`, "m").exec(
    read("deploy/deploy.sh"),
  )?.[1];
  if (value === undefined) {
    throw new Error(`deploy/deploy.sh holds no ${list}="…" list any more.`);
  }
  return value.split(/\s+/).filter(Boolean);
}

const staging = parseEnv(read("deploy/env.staging.example"));

function composeService(service: string): string {
  const text = read("compose.yaml");
  const start = text.search(new RegExp(`^  ${service}:$`, "m"));
  if (start === -1) {
    throw new Error(`compose.yaml declares no ${service} service any more.`);
  }
  const rest = text.slice(start + 1);
  const end = rest.search(/^  [a-z][a-z0-9-]*:$/m);
  return end === -1 ? rest : rest.slice(0, end);
}

const missing = (
  wanted: ReadonlyArray<string>,
  present: (name: string) => boolean,
) => wanted.filter((name) => !present(name));

describe("the names a client of the realm is read under", () => {
  it("are found, so the cases below have something to look for", () => {
    expect(names.ids.length).toBeGreaterThan(0);
    expect(names.secrets.length).toBeGreaterThan(0);
    expect(names.addresses.length).toBeGreaterThan(0);
  });

  it("are required by deploy.sh: each secret, with a secret's checks", () => {
    const list = deployList("secrets");

    expect(
      missing(names.secrets, (name) => list.includes(name)),
      'add to the secrets="…" list in deploy/deploy.sh',
    ).toEqual([]);
  });

  it("are required by deploy.sh: each address, as https:// with no path", () => {
    const list = deployList("addresses");

    expect(
      missing(names.addresses, (name) => list.includes(name)),
      'add to the addresses="…" list in deploy/deploy.sh',
    ).toEqual([]);
  });

  it("are required by deploy.sh: each client id", () => {
    const list = deployList("others");

    expect(
      missing(names.ids, (name) => list.includes(name)),
      'add to the others="…" list in deploy/deploy.sh',
    ).toEqual([]);
  });

  it("are each named in env.staging.example", () => {
    expect(
      missing(
        [...names.ids, ...names.secrets, ...names.addresses],
        (name) => name in staging,
      ),
      "add to deploy/env.staging.example",
    ).toEqual([]);
  });

  it("carry no secret's value in env.staging.example", () => {
    expect(names.secrets.filter((name) => staging[name])).toEqual([]);
  });

  it("are handed to the Broker by compose.yaml, which refuses to start without them", () => {
    // What a missing line does: `docs/broker/clients.md`, "An unset name
    // survives the import".
    const keycloak = composeService("keycloak");

    expect(
      missing([...names.ids, ...names.secrets, ...names.addresses], (name) =>
        new RegExp(
          `^ +${name}: \\$\\{${name}:\\?declare it in \\.env\\}$`,
          "m",
        ).test(keycloak),
      ),
      "add NAME: ${NAME:?declare it in .env} to the keycloak service's environment in compose.yaml",
    ).toEqual([]);
  });
});
