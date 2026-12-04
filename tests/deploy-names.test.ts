import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { describe, expect, it } from "vitest";
import { clientNames } from "./realm.ts";

/**
 * The deploy carries every name a client of the realm is read under.
 *
 * Adding a Brokered App is an entry in `broker/realm/base.json` and its names
 * in `.env`, which `referenced-secrets.test.ts` checks. The deploy surface
 * restates those names, and nothing else checks that it does. A name missing
 * from `deploy/deploy.sh` is neither cleared, nor required, nor checked for
 * its shape; the deploy succeeds, and Keycloak imports a client whose secret
 * is the literal `${NAME}`. The Person meets it as `invalid_client`, on a page
 * of the application's own that names nothing in this repository.
 *
 * Containment, not equality: every list here also holds names no client is
 * read under.
 */

const ROOT = new URL("../", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, ROOT), "utf8");

const names = clientNames();

/** One of the variable lists `deploy.sh` clears, requires and checks. */
function deployList(list: string): ReadonlyArray<string> {
  const value = new RegExp(`^${list}="([^"]*)"`, "m").exec(
    read("deploy/deploy.sh"),
  )?.[1];
  if (value === undefined) {
    throw new Error(`deploy/deploy.sh holds no ${list}="…" list any more.`);
  }
  return value.split(/\s+/).filter(Boolean);
}

/** What `deploy/env.staging.example` assigns, each name with its value. */
const staging = parseEnv(read("deploy/env.staging.example"));

/** The lines of one service in `compose.yaml`, up to the next service. */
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
    // A scan that found nothing would pass every case below in silence.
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
    // Without the line, Keycloak imports the literal `${NAME}`, and the cases
    // that fail say which client is wrong rather than which line is missing.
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
