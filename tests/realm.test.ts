import { describe, expect, it } from "vitest";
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

/**
 * Keycloak keeps `clients.description` in a `varchar(255)`. With a longer one,
 * the import of the whole realm fails and names no client and no field. The
 * Broker then does not start, and every case in every other file fails.
 */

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
