import { describe, expect, it } from "vitest";
import base from "../broker/realm/base.json" with { type: "json" };
import { readAsAnAdministrator } from "./administrator.ts";
import {
  type Asked,
  attempt,
  authenticate,
  follow,
  readableTextOf,
  termsFormOn,
} from "./brokered-app.ts";
import { CONFIDENTIAL_CLIENT, PUBLIC_CLIENT } from "./clients.ts";
import {
  AFFIRMING_SOURCE_A,
  aNewcomerWhoseAddressIsAffirmed,
} from "./mock-identity-source.ts";
import {
  A_PASSWORD,
  choosePassword,
  freshAddress,
  openConfirmation,
  pageIn,
  register,
} from "./registering.ts";

/**
 * The terms of the sign-in service and the information Art. 13 GDPR requires,
 * shown once, when the Person is created, and accepted before any application
 * receives anything (ADR-0027). Accepted as terms, never as consent.
 *
 * "Once" is once per version: the Broker records which version a Person
 * accepted, and asks whoever holds no acceptance of the version the realm
 * declares.
 */

/** The version the realm declares, read from the declaration itself. */
const VERSION = (() => {
  const action = base.requiredActions.find(
    ({ alias }) => alias === "citsci-sign-in-terms",
  );
  const version =
    action && "version" in action.config ? action.config.version : undefined;
  if (!version) throw new Error("The realm declares no sign-in terms version.");
  return version;
})();

/** What the Broker recorded on the Person holding `address`, as an
 *  administrator reads it. The record exists for whoever later has to show
 *  what a Person accepted, and no token carries it, so reading it as they
 *  would is the behaviour under test rather than a substitute for it. */
async function recordOf(address: string): Promise<Record<string, string[]>> {
  const found = (await readAsAnAdministrator(
    `users?email=${encodeURIComponent(address)}&exact=true`,
  )) as Array<{ attributes?: Record<string, string[]> }>;
  if (found.length !== 1) {
    throw new Error(`${found.length} Persons hold ${address}, not one.`);
  }
  return found[0]?.attributes ?? {};
}

const kinds = (asked: Asked[]) => asked.map((page) => page.kind);

const termsPage = (asked: Asked[]): string => {
  const page = asked.find((each) => each.kind === "terms");
  if (!page) throw new Error(`No terms among ${kinds(asked).join(", ")}.`);
  return page.html;
};

describe("the sign-in service's terms", () => {
  it("are shown when a Person is created, accepted, and not shown again", async () => {
    const newcomer = aNewcomerWhoseAddressIsAffirmed();

    const created = await authenticate(
      CONFIDENTIAL_CLIENT,
      newcomer.through(AFFIRMING_SOURCE_A),
    );
    // Before the grant screen, so before the application is named a single
    // claim, and before the code that carries them.
    expect(kinds(created.asked)).toEqual([
      "choose-source",
      "sign-in",
      "terms",
      "consent",
    ]);
    expect((await recordOf(newcomer.address)).signInTermsVersion).toEqual([
      VERSION,
    ]);

    // Again, in a browser holding no Broker session: signing in is asked
    // for, the terms are not.
    const again = await authenticate(
      CONFIDENTIAL_CLIENT,
      newcomer.through(AFFIRMING_SOURCE_A),
    );
    expect(kinds(again.asked)).toEqual(["choose-source", "sign-in"]);
    expect(again.claims.sub).toBe(created.claims.sub);

    // And at another application: its own grant, and still not the terms.
    // They are the sign-in service's, accepted once for every application.
    const elsewhere = await authenticate(
      PUBLIC_CLIENT,
      newcomer.through(AFFIRMING_SOURCE_A),
    );
    expect(kinds(elsewhere.asked)).toEqual([
      "choose-source",
      "sign-in",
      "consent",
    ]);
  });

  it("carry the Art. 13 information and the version being accepted", async () => {
    const newcomer = aNewcomerWhoseAddressIsAffirmed();
    const { asked } = await authenticate(
      CONFIDENTIAL_CLIENT,
      newcomer.through(AFFIRMING_SOURCE_A),
    );

    const shown = readableTextOf(termsPage(asked));
    expect(shown).toContain("Terms of the Ibercivis sign-in service");
    expect(shown).toContain("Art. 13 GDPR");
    expect(shown).toContain(`Version ${VERSION}`);
  });

  it("record the version accepted and when, and nothing named consent", async () => {
    const before = new Date();
    const newcomer = aNewcomerWhoseAddressIsAffirmed();
    const { asked } = await authenticate(
      CONFIDENTIAL_CLIENT,
      newcomer.through(AFFIRMING_SOURCE_A),
    );
    const after = new Date();

    const record = await recordOf(newcomer.address);
    expect(record.signInTermsVersion).toEqual([VERSION]);
    const [acceptedAt] = record.signInTermsAcceptedAt ?? [];
    const at = new Date(acceptedAt ?? "");
    // Keycloak's clock and this one are the same machine's, to the second.
    expect(at.getTime()).toBeGreaterThanOrEqual(before.getTime() - 1000);
    expect(at.getTime()).toBeLessThanOrEqual(after.getTime() + 1000);

    // Terms, never consent (ADR-0027): neither the page nor the record says
    // otherwise. The grant screen that follows is Keycloak's consent, and
    // ADR-0028's, which is why only the terms page is read.
    expect(readableTextOf(termsPage(asked))).not.toMatch(/consent/i);
    expect(Object.keys(record).join(" ")).not.toMatch(/consent/i);
  });

  it("let nobody in who declines them, record nothing, and ask again", async () => {
    const newcomer = aNewcomerWhoseAddressIsAffirmed();
    const arrival = newcomer.through(AFFIRMING_SOURCE_A);

    const declined = await attempt(CONFIDENTIAL_CLIENT, {
      ...arrival,
      as: { ...arrival.as, declinesTerms: true },
    });
    expect(declined).toEqual({
      outcome: "refused-at-authorization",
      error: "access_denied",
    });
    expect(
      (await recordOf(newcomer.address)).signInTermsVersion,
    ).toBeUndefined();

    const accepted = await authenticate(
      CONFIDENTIAL_CLIENT,
      newcomer.through(AFFIRMING_SOURCE_A),
    );
    expect(kinds(accepted.asked)).toContain("terms");
  });

  it("are shown to a Person who registered, once their password is chosen", async () => {
    const address = freshAddress();
    const { browser } = await register(CONFIDENTIAL_CLIENT, address);
    const form = await openConfirmation(browser, CONFIDENTIAL_CLIENT, address);

    const page = pageIn(
      await follow(
        browser,
        await choosePassword(browser, form, A_PASSWORD),
        CONFIDENTIAL_CLIENT,
      ),
    );
    expect(termsFormOn(page)).toBeDefined();
  });
});
