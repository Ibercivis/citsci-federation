import { describe, expect, it } from "vitest";
import { configured } from "./broker.ts";
import { ACCOUNT_CONSOLE, type Client, PUBLIC_CLIENT } from "./clients.ts";
import { asImported, declaredClients } from "./realm.ts";
import { runningStack } from "./stack.ts";
import {
  Browser,
  attempt,
  createPkce,
  follow,
  formsOn,
  linkTextsOn,
  requestAuthorization,
} from "./brokered-app.ts";
import base from "../broker/realm/base.json" with { type: "json" };
import testing from "../broker/realm/testing.json" with { type: "json" };

/**
 * Seam 2: the running Broker is the declaration `BROKER_MODE` claims. What each
 * mode holds: `broker/README.md`, "Two layers, one realm". An entry is expected
 * exactly when its layer is claimed, so a testing layer that another mode left
 * in the database fails too.
 *
 * The clients come from `declaredClients`, not from the layer files. The base
 * file declares no `clients`, so `runIf` below would skip its cases in silence.
 */

const MODE = configured("BROKER_MODE");
const TESTING_CLAIMED = MODE === "testing";

interface Layer {
  clients?: ReadonlyArray<{
    clientId: string;
    name?: string;
    redirectUris?: ReadonlyArray<string>;
  }>;
  identityProviders?: ReadonlyArray<{ alias: string; displayName: string }>;
  users?: ReadonlyArray<{
    username: string;
    credentials?: ReadonlyArray<{ type: string; value: string }>;
  }>;
}

const LOOKED_FOR: ReadonlyArray<keyof Layer> = [
  "clients",
  "identityProviders",
  "users",
];

const LAYERS: ReadonlyArray<[string, Layer, boolean]> = [
  ["base", { ...base, clients: declaredClients("base") }, true],
  [
    "testing",
    { ...testing, clients: declaredClients("testing") },
    TESTING_CLAIMED,
  ],
];

/** Vitest refuses a suite with no case in it, so a layer with none of these
 *  kinds drops out. */
const LOOKED_FOR_IN = LAYERS.filter(([, layer]) =>
  LOOKED_FOR.some((kind) => (layer[kind]?.length ?? 0) > 0),
);

const presence = (expected: boolean) => (expected ? "present" : "absent");

const NOT_THE_CLAIMED_MODE = `This Broker is not the ${MODE} declaration: built for another BROKER_MODE, or holding a realm a stack in another mode left in the database. Recreate the declared stack with:  ${runningStack().recreate}`;

async function landingFor(client: Client) {
  const browser = new Browser();
  const { challenge } = createPkce("S256");
  const response = await requestAuthorization(browser, client, {
    nonce: "declaration-check",
    code_challenge: challenge,
    code_challenge_method: "S256",
  });
  return follow(browser, response, client);
}

/** A client the Broker does not know gets an error page, with no form. */
async function offersSignIn(client: Client): Promise<boolean> {
  const landing = await landingFor(client);
  if (landing.at !== "a page") return false;
  return formsOn(landing.page).some(
    (form) => "username" in form.fields && "password" in form.fields,
  );
}

/** From the Account Console, which every realm has. A client from the testing
 *  layer finds no page on a `production` Broker, and the base's sources would
 *  read as absent. */
async function signInPageLinks(): Promise<string[]> {
  const landing = await landingFor(ACCOUNT_CONSOLE);
  if (landing.at !== "a page") {
    throw new Error(
      "The Account Console was sent back without a sign-in page.",
    );
  }
  return linkTextsOn(landing.page.html);
}

describe(`the running Broker is the ${MODE} declaration`, () => {
  it("knows how to look for every kind of entry the testing layer declares", () => {
    const unknown = Object.keys(testing).filter(
      (kind) => !(LOOKED_FOR as ReadonlyArray<string>).includes(kind),
    );
    expect(
      unknown,
      "The testing layer declares a kind this suite cannot look for. Teach tests/declaration.test.ts to find it the way a Brokered App or a Person would.",
    ).toEqual([]);
  });

  describe.each(LOOKED_FOR_IN)("the %s layer", (_layer, layer, expected) => {
    // One case per redirect URI: Keycloak refuses each address the client is not
    // registered at, and no other case would notice. A mobile Brokered App adds a
    // redirect URI to the client of its web app (ADR-0022).
    const clients = (layer.clients ?? []).flatMap((declared) =>
      (declared.redirectUris ?? [""]).map((redirectUri) => ({
        id: asImported(declared.clientId),
        name: declared.name ?? declared.clientId,
        redirectUri: asImported(redirectUri),
      })),
    );
    const sources = layer.identityProviders ?? [];
    const users = layer.users ?? [];

    it.runIf(clients.length > 0).each(clients)(
      `has client $id at $redirectUri ${presence(expected)}`,
      async (client: Client) => {
        expect(await offersSignIn(client), NOT_THE_CLAIMED_MODE).toBe(expected);
      },
    );

    it.runIf(sources.length > 0).each(sources)(
      `has Identity Source $alias ${presence(expected)} on the sign-in page`,
      async (declared) => {
        const links = await signInPageLinks();
        expect(
          links.some((text) => text.includes(declared.displayName)),
          NOT_THE_CLAIMED_MODE,
        ).toBe(expected);
      },
    );

    it.runIf(users.length > 0).each(users)(
      `has Identity $username ${presence(expected)}`,
      async (declared) => {
        const password =
          declared.credentials?.find((c) => c.type === "password")?.value ?? "";
        const result = await attempt(PUBLIC_CLIENT, {
          pkce: createPkce("S256"),
          as: { username: declared.username, password },
        });
        expect(result.outcome === "authenticated", NOT_THE_CLAIMED_MODE).toBe(
          expected,
        );
      },
    );
  });
});
