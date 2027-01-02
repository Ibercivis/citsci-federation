import { afterEach, describe, expect, it } from "vitest";
import {
  asImported,
  declaredClients,
  declaredCredentials,
  declaredSource,
} from "./realm.ts";

const UNDECLARED = "no-identity-source-is-declared-under-this";

describe("an alias the realm declares no Identity Source under", () => {
  it("is refused in the same words by either reader", () => {
    const refusal = new Error(
      `The realm declares no Identity Source under ${UNDECLARED}: either ` +
        "that alias moved, or the source was never added to the realm.",
    );

    expect(() => declaredSource(UNDECLARED)).toThrow(refusal);
    expect(() => declaredCredentials(UNDECLARED)).toThrow(refusal);
  });
});

/** Keycloak keeps a client's description in a `varchar(255)`. A longer one fails
 *  the import of the whole realm, and the error names no client and no field. */
const KEYCLOAK_VARCHAR = 255;

const clients = (["base", "testing"] as const).flatMap((layer) =>
  declaredClients(layer).map((client) => ({
    clientId: asImported(client.clientId),
    name: asImported(client.name),
    description: asImported(client.description),
  })),
);

describe("every client the realm declares", () => {
  it.each(clients)(
    "fits Keycloak's columns: $clientId",
    ({ clientId, name, description }) => {
      const tooLong = Object.entries({ clientId, name, description })
        .filter(([, value]) => value.length > KEYCLOAK_VARCHAR)
        .map(([field, value]) => `${field} is ${value.length} characters`);

      expect(tooLong).toEqual([]);
    },
  );
});

describe("a declaration string with a default, as Keycloak imports it", () => {
  const A_NAME_NOTHING_ELSE_READS = "CONFORMANCE_REALM_TEST_ADDRESS";
  afterEach(() => {
    delete process.env[A_NAME_NOTHING_ELSE_READS];
  });

  it.each([
    ["is unset", undefined, "http://localhost:3005"],
    ["is set", "http://localhost:4000", "http://localhost:4000"],
    ["is set to nothing", "", ""],
  ])("when the name %s", (_when, value, imported) => {
    if (value !== undefined) process.env[A_NAME_NOTHING_ELSE_READS] = value;

    expect(
      asImported(`\${${A_NAME_NOTHING_ELSE_READS}:http://localhost:3005}`),
    ).toBe(imported);
  });
});
