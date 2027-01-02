import { describe, expect, it } from "vitest";
import { CONFIDENTIAL_CLIENT } from "./clients.ts";
import {
  authenticate,
  everyPlace,
  introspect,
  linkTextsOn,
  userinfo,
  verifyAccessToken,
} from "./brokered-app.ts";
import { PERSON_IDENTIFIER } from "./broker.ts";
import {
  AFFIRMING_SOURCE_A,
  AFFIRMING_SOURCE_B,
  MOCK_IDENTITY_SOURCES,
  SCOPE_ASKING_FOR_NAMES,
  type MockIdentity,
  aRelocatingIdentity,
  arriving,
  signInAtMock,
} from "./mock-identity-source.ts";

/** The Mock Identity Source: `mock-identity-source/README.md`. Also asserted
 *  at the source's own seam, because the Broker passes on its own claims,
 *  never the source's. */

/** An affirming source, so that no mail to confirm the address comes first
 *  (ADR-0004). */
const arrivingAs = (identity: MockIdentity) =>
  arriving(AFFIRMING_SOURCE_A, identity);

describe("a Person arriving through the Mock Identity Source", () => {
  it("reaches a Brokered App with valid tokens and a Person Identifier", async () => {
    const { claims } = await authenticate(
      CONFIDENTIAL_CLIENT,
      arrivingAs("mock-verified"),
    );

    expect(claims.sub).toMatch(PERSON_IDENTIFIER);
    expect(claims.voperson_id).toBe(claims.sub);
  });

  it("is the same Person each time they arrive", async () => {
    // Two browsers: nothing carries over between the arrivals but the Identity.
    const first = await authenticate(
      CONFIDENTIAL_CLIENT,
      arrivingAs("mock-verified"),
    );
    const second = await authenticate(
      CONFIDENTIAL_CLIENT,
      arrivingAs("mock-verified"),
    );

    expect(second.claims.sub).toBe(first.claims.sub);
  });

  it("is never known to a Brokered App by the source's own identifier", async () => {
    const sourceSub = (await signInAtMock("mock-verified")).idToken.sub;
    expect(sourceSub, "the source names nobody").toEqual(expect.any(String));
    const { claims, accessToken } = await authenticate(
      CONFIDENTIAL_CLIENT,
      arrivingAs("mock-verified"),
    );
    const places: Array<[string, unknown]> = [
      ["the ID token", claims],
      [
        "the access token",
        await verifyAccessToken(accessToken, CONFIDENTIAL_CLIENT),
      ],
      ["the userinfo response", (await userinfo(accessToken)).body],
      [
        "the introspection response",
        (await introspect(CONFIDENTIAL_CLIENT, accessToken)).body,
      ],
    ];

    for (const [place, body] of places) {
      expect(JSON.stringify(body), place).not.toContain(sourceSub);
    }
  });
});

describe("a Person arriving through either of two sources", () => {
  it("leaves a Brokered App unable to tell which one they used", async () => {
    // Why: `docs/specs/spec-shared-identification.md`, "never to learn which
    // Identity Source".
    const throughA = await everyPlace(
      CONFIDENTIAL_CLIENT,
      arriving(AFFIRMING_SOURCE_A, "either-verified"),
    );
    const throughB = await everyPlace(
      CONFIDENTIAL_CLIENT,
      arriving(AFFIRMING_SOURCE_B, "either-verified"),
    );
    expect(throughB.idToken.sub).toBe(throughA.idToken.sub);

    const address = String(throughA.idToken.email);
    const sourceNames = MOCK_IDENTITY_SOURCES.flatMap((source) => [
      source.alias,
      source.name,
    ]);
    for (const [index, [place, body]] of throughA.places.entries()) {
      const [, other] = throughB.places[index] ?? [place, {}];
      expect(Object.keys(other).toSorted(), place).toEqual(
        Object.keys(body).toSorted(),
      );
      for (const seen of [body, other]) {
        // Without the address: its domain, `mock.test`, could collide with an
        // alias.
        const text = JSON.stringify(seen).replaceAll(address, "");
        for (const name of sourceNames) {
          expect(text, place).not.toContain(name);
        }
      }
    }
  });
});

describe("the Mock Identity Source on the Broker's sign-in page", () => {
  it("tells a Person every one of them is not a launch source", async () => {
    const { asked } = await authenticate(CONFIDENTIAL_CLIENT);
    const signInPage = asked.find((page) => page.kind === "sign-in");

    const offered = linkTextsOn(signInPage?.html ?? "").filter((text) =>
      /mock/i.test(text),
    );

    expect(offered).toHaveLength(MOCK_IDENTITY_SOURCES.length);
    for (const name of offered) expect(name).toMatch(/not for launch/i);
  });

  it("offers every source the mock stands behind", async () => {
    const { asked } = await authenticate(CONFIDENTIAL_CLIENT);
    const signInPage = asked.find((page) => page.kind === "sign-in");

    const offered = linkTextsOn(signInPage?.html ?? "");

    for (const source of MOCK_IDENTITY_SOURCES) {
      expect(
        offered.some((text) => text.includes(source.name)),
        `${source.alias} is not offered, so nobody can sign in through it`,
      ).toBe(true);
    }
  });
});

/** A source that said the same in the ID token and in userinfo would let the
 *  case about the `trustEmail` advisory pass without staging it. */
describe("the Mock Identity Source says what it is told to", () => {
  it("can present an address as unverified", async () => {
    const { idToken, userinfo: fromUserinfo } =
      await signInAtMock("mock-unverified");

    for (const claims of [idToken, fromUserinfo]) {
      expect(claims).toMatchObject({
        email: "shared@mock.test",
        email_verified: false,
      });
    }
  });

  it("can say one thing about an address in the ID token and another in userinfo", async () => {
    const { idToken, userinfo: fromUserinfo } =
      await signInAtMock("mock-split");

    expect(idToken).toMatchObject({
      email: "split@mock.test",
      email_verified: true,
    });
    expect(fromUserinfo).toMatchObject({
      email: "shared@mock.test",
      email_verified: false,
    });
  });

  it("puts a name in the ID token when asked for profile, and only then", async () => {
    const named = await signInAtMock(
      "advisory-split-named",
      SCOPE_ASKING_FOR_NAMES,
    );
    const unnamed = await signInAtMock("advisory-split-named");

    expect(named.idToken).toMatchObject({
      name: "Advisory Split",
      preferred_username: "advisory-split",
    });
    expect(named.userinfo).not.toHaveProperty("name");
    expect(
      unnamed.idToken,
      "a source that always sent a name would pass every case as the named one",
    ).not.toHaveProperty("name");
  });

  it("can give an address in userinfo and say nothing about whether it is verified", async () => {
    const { idToken, userinfo: fromUserinfo } =
      await signInAtMock("advisory-silent");

    expect(idToken).toMatchObject({
      email: "advisory@mock.test",
      email_verified: false,
    });
    expect(fromUserinfo).toMatchObject({ email: "advisory@mock.test" });
    expect(fromUserinfo).not.toHaveProperty("email_verified");
  });

  it("can give one Identity another address the next time it signs in", async () => {
    // The same `sub` both times, or the case about an address changing
    // upstream stages nothing.
    const identity = aRelocatingIdentity();

    const before = await signInAtMock(identity.credentials("before"));
    const after = await signInAtMock(identity.credentials("after"));

    for (const [answer, label] of [
      [before, "before"],
      [after, "after"],
    ] as const) {
      for (const claims of [answer.idToken, answer.userinfo]) {
        expect(claims).toMatchObject({
          sub: identity.subject,
          email: identity.address(label),
          email_verified: true,
        });
      }
    }
    expect(identity.address("after")).not.toBe(identity.address("before"));
  });
});
