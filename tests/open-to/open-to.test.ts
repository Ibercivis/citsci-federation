import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  NEWCOMERS,
  aNewcomerUnder,
} from "../../mock-identity-source/newcomers.ts";
import { readAsAnAdministrator } from "../administrator.ts";
import {
  type Attempt,
  Browser,
  attempt,
  authenticate,
  createPkce,
  follow,
  postToken,
  readableTextOf,
  requestAuthorization,
} from "../brokered-app.ts";
import { CLIENT_TYPES, CONFIDENTIAL_CLIENT } from "../clients.ts";
import { linkMailedTo, mailsTo } from "../mailbox.ts";
import {
  AFFIRMING_SOURCE_A,
  SOURCE_AFFIRMING_NOTHING,
  aNewcomerWhoseAddressIsAffirmed,
} from "../mock-identity-source.ts";
import { declaredText } from "../realm.ts";
import {
  aPersonWithACredential,
  askForRecovery,
  freshAddress,
  pageIn,
  pageOf,
  register,
} from "../registering.ts";
import {
  EVERYONE,
  NOTHING_SET,
  openTheBrokerTo,
  refusalToStart,
} from "./broker-open-to.ts";

/** The rules these cases check: `docs/broker/open-to.md`. */

const NOT_OPEN = declaredText("brokerNotOpen");

const teammate = freshAddress();
const teammateWithAnIdentity = aNewcomerWhoseAddressIsAffirmed();
const claimedAtASourceThatChecksNothing = aNewcomerUnder(NEWCOMERS.unverified);

const TEAM = [
  ` ${teammate.toUpperCase()}`,
  teammateWithAnIdentity.address,
  claimedAtASourceThatChecksNothing.address,
].join(",");

const personsAt = async (address: string): Promise<number> =>
  (
    (await readAsAnAdministrator(
      `users?email=${encodeURIComponent(address)}&exact=true`,
    )) as unknown[]
  ).length;

const expectNotOpen = (result: Attempt): void => {
  expect(result).toEqual({
    outcome: "refused-in-the-browser",
    complaint: expect.stringContaining(NOT_OPEN),
  });
};

const withPassword = (person: { address: string; password: string }) => ({
  as: { username: person.address, password: person.password },
  pkce: createPkce("S256"),
});

let outsider: { address: string; password: string };
const theirBrowser = new Browser();
let theirPersonIdentifier: unknown;

beforeAll(async () => {
  openTheBrokerTo(EVERYONE);
  outsider = await aPersonWithACredential(CONFIDENTIAL_CLIENT);
  const { claims } = await authenticate(CONFIDENTIAL_CLIENT, {
    ...withPassword(outsider),
    browser: theirBrowser,
  });
  theirPersonIdentifier = claims.sub;
  openTheBrokerTo(TEAM);
});

afterAll(() => openTheBrokerTo(NOTHING_SET));

describe("a Broker open to a list of addresses", () => {
  it("refuses a registration at another address, and creates no Person", async () => {
    const address = freshAddress();

    const { landing } = await register(CONFIDENTIAL_CLIENT, address);

    expect(readableTextOf(pageIn(landing).html)).toContain(NOT_OPEN);
    expect(await personsAt(address)).toBe(0);
    expect(await mailsTo(address)).toEqual([]);
  });

  it("refuses an Identity at another address, and creates no Person", async () => {
    const newcomer = aNewcomerWhoseAddressIsAffirmed();

    const result = await attempt(
      CONFIDENTIAL_CLIENT,
      newcomer.through(AFFIRMING_SOURCE_A),
    );

    expectNotOpen(result);
    expect(await personsAt(newcomer.address)).toBe(0);
  });

  it.each(CLIENT_TYPES)(
    "refuses a Person who is not on the list at the %s client",
    async (_type, client) => {
      expectNotOpen(await attempt(client, withPassword(outsider)));
    },
  );

  it("refuses them when the request asks for the check itself, which Keycloak could skip", async () => {
    const result = await attempt(CONFIDENTIAL_CLIENT, {
      ...withPassword(outsider),
      params: { kc_action: "citsci-open-to-sign-in" },
    });

    expectNotOpen(result);
  });

  it("refuses them in a browser that already has a Broker session", async () => {
    const { challenge } = createPkce("S256");

    const page = await pageOf(
      theirBrowser,
      await requestAuthorization(theirBrowser, CONFIDENTIAL_CLIENT, {
        code_challenge: challenge,
        code_challenge_method: "S256",
      }),
      CONFIDENTIAL_CLIENT,
    );

    expect(readableTextOf(page.html)).toContain(NOT_OPEN);
  });

  it("refuses them on the link of a recovery mail", async () => {
    const before = await mailsTo(outsider.address);
    const { browser } = await askForRecovery(
      CONFIDENTIAL_CLIENT,
      outsider.address,
    );

    const page = await pageOf(
      browser,
      await browser.get(await linkMailedTo(outsider.address, before)),
      CONFIDENTIAL_CLIENT,
    );

    expect(readableTextOf(page.html)).toContain(NOT_OPEN);
  });

  it("issues them no token for a password sent with no browser", async () => {
    const { status, body } = await postToken({
      grant_type: "password",
      client_id: "admin-cli",
      username: outsider.address,
      password: outsider.password,
    });

    expect({ status, error: body.error }).toEqual({
      status: 400,
      error: "invalid_grant",
    });
  });

  it("refuses somebody who claimed a listed address and then confirmed another one", async () => {
    const address = freshAddress();
    const browser = new Browser();
    const { username, password } = claimedAtASourceThatChecksNothing;
    const arrival = await attempt(CONFIDENTIAL_CLIENT, {
      as: { through: SOURCE_AFFIRMING_NOTHING, username, password, address },
      pkce: createPkce("S256"),
      browser,
    });
    expect(arrival.outcome).toBe("refused-in-the-browser");

    await follow(
      browser,
      await browser.get(await linkMailedTo(address)),
      CONFIDENTIAL_CLIENT,
    );

    expectNotOpen(
      await attempt(CONFIDENTIAL_CLIENT, {
        as: { through: SOURCE_AFFIRMING_NOTHING, username, password },
        pkce: createPkce("S256"),
      }),
    );
  });

  it("lets a listed address register and sign in at each client", async () => {
    const person = await aPersonWithACredential(
      CONFIDENTIAL_CLIENT,
      undefined,
      teammate,
    );

    for (const [, client] of CLIENT_TYPES) {
      const { claims } = await authenticate(client, withPassword(person));
      expect(claims.email).toBe(teammate);
    }
  });

  it("lets in an Identity whose address is listed", async () => {
    const { claims } = await authenticate(
      CONFIDENTIAL_CLIENT,
      teammateWithAnIdentity.through(AFFIRMING_SOURCE_A),
    );

    expect(claims.email).toBe(teammateWithAnIdentity.address);
  });
});

describe("a setting that names nobody", () => {
  it.concurrent.each([
    "everybody",
    "@ibercivis.es",
    "*@ibercivis.es",
    "alice@example.org;",
    " , ",
  ])(
    "stops the Broker from starting: %j",
    async (who) => {
      expect(await refusalToStart(who)).toContain(
        'BROKER_OPEN_TO is "everyone"',
      );
    },
    90_000,
  );

  it.concurrent("stops a Broker in production from starting: no value", async () => {
    expect(await refusalToStart(NOTHING_SET, "production")).toContain(
      "A Broker in production needs one of the two",
    );
  }, 90_000);
});

describe("the Broker, opened to everyone again", () => {
  beforeAll(() => openTheBrokerTo(EVERYONE));

  it("lets in the Person it refused, as the same Person", async () => {
    const { claims } = await authenticate(
      CONFIDENTIAL_CLIENT,
      withPassword(outsider),
    );

    expect(claims.sub).toBe(theirPersonIdentifier);
  });

  it("creates a Person at an address that was on no list", async () => {
    const newcomer = aNewcomerWhoseAddressIsAffirmed();

    const { claims } = await authenticate(
      CONFIDENTIAL_CLIENT,
      newcomer.through(AFFIRMING_SOURCE_A),
    );

    expect(claims.email).toBe(newcomer.address);
  });
});
