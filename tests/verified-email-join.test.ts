import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { CONFIDENTIAL_CLIENT } from "./clients.ts";
import {
  type Attempt,
  type AttemptOptions,
  Browser,
  attempt,
  authenticate,
  everyPlace,
  follow,
  formsOn,
  introspect,
  readableTextOf,
  refresh,
  termsFormOn,
  userinfo,
  verifyIdToken,
} from "./brokered-app.ts";
import { PERSON_IDENTIFIER } from "./broker.ts";
import { writeAsAnAdministrator } from "./administrator.ts";
import { register } from "./registering.ts";
import { linkMailedTo, mailCountTo, mailsSince, mailsTo } from "./mailbox.ts";
import {
  AFFIRMING_SOURCE_A,
  AFFIRMING_SOURCE_B,
  AFFIRMING_SOURCE_ASKING_FOR_NAMES,
  AFFIRMING_SOURCE_SENDING_NO_ADDRESS,
  SOURCE_AFFIRMING_NOTHING,
  type MockIdentity,
  aNewcomerArriving,
  aNewcomerWhoseAddressIsAffirmed,
  aNewcomerWhoseAffirmedAddressIsUnusable,
  aNewcomerWhoseSourceSendsNoAddress,
  aRelocatingIdentity,
  addressOf,
  arriving,
} from "./mock-identity-source.ts";

/**
 * ADR-0004's join, held against `broker/verified-email/` and the realm's
 * `citsci first broker login` flow. Keycloak's join reads the address and never
 * `email_verified`, so take either away and these cases go red.
 *
 * Each case makes its own Person at an address of its own: the suite shares one
 * Broker, and a Person outlives the case that created them.
 */

const whatThePersonWasTold = (result: Attempt): string =>
  result.outcome === "refused-in-the-browser"
    ? result.complaint
    : `no page: the flow ended as ${result.outcome}`;

/**
 * The wording of the Broker's own offer to attach an arrival to the Person who
 * already holds the address: the page the built-in `first broker login` flow
 * shows, and the one ADR-0004 gave up in order to ask nothing. No case here
 * may be shown it.
 */
const OFFERS_A_JOIN = /already exists|add to existing account/i;

const takeTheAddressFirst = (identity: MockIdentity) =>
  attempt(CONFIDENTIAL_CLIENT, arriving(SOURCE_AFFIRMING_NOTHING, identity));

/** The same, but through a source the Broker trusts — one whose userinfo
 *  hands over an address with no verdict attached. */
const takeTheAddressSilently = (identity: MockIdentity) =>
  attempt(CONFIDENTIAL_CLIENT, arriving(AFFIRMING_SOURCE_B, identity));

async function personFrom(arrival: AttemptOptions): Promise<string> {
  const { claims } = await authenticate(CONFIDENTIAL_CLIENT, arrival);
  expect(claims.sub).toMatch(PERSON_IDENTIFIER);
  return claims.sub as string;
}

/** What a Brokered App knows a Person by: what it keys their data and their
 *  roles against (ADR-0003). */
const thePersonIn = ({
  sub,
  email,
  email_verified,
}: Record<string, unknown>) => ({
  sub,
  email,
  email_verified,
});

async function whoTheAppSees(arrival: AttemptOptions) {
  const { claims, accessToken } = await authenticate(
    CONFIDENTIAL_CLIENT,
    arrival,
  );
  const { body } = await userinfo(accessToken);
  return { idToken: thePersonIn(claims), userinfo: thePersonIn(body) };
}

const personArrivingWithAVerifiedEmail = (
  identity: MockIdentity,
): Promise<string> => personFrom(arriving(AFFIRMING_SOURCE_A, identity));

/**
 * ADR-0004, "What enforces the negative direction" (`issue #149`).
 *
 * **A mail arriving is how these cases know the Broker stopped the join.** The
 * page saying so is Keycloak's own wording, and the flow could stop on a page
 * for other reasons, a missing `nonce` for instance. Only this rule mails the
 * address.
 */
describe("an unverified address joins no existing Person until its mail is answered", () => {
  it("mails an Identity whose own source does not affirm its address", async () => {
    const person = await personArrivingWithAVerifiedEmail("takeover-verified");
    const address = addressOf("takeover-unverified");
    const mailsAlreadyThere = await mailsTo(address);

    const takeover = await attempt(
      CONFIDENTIAL_CLIENT,
      arriving(AFFIRMING_SOURCE_B, "takeover-unverified"),
    );

    // Waited for: the Broker sends the mail inside the request that ended on
    // that page, so counting at once races the mail catcher.
    expect(takeover.outcome).toBe("refused-in-the-browser");
    await linkMailedTo(address, mailsAlreadyThere);
    expect(await mailsSince(address, mailsAlreadyThere)).toHaveLength(1);
    expect(
      JSON.stringify(takeover),
      "nothing of that Person came back",
    ).not.toContain(person);
  });

  it("mails an affirmed address when the Broker does not trust that source", async () => {
    const person = await personArrivingWithAVerifiedEmail("untrusted-verified");
    const address = addressOf("untrusted-verified");
    const mailsAlreadyThere = await mailsTo(address);

    const throughUntrusted = await attempt(
      CONFIDENTIAL_CLIENT,
      arriving(SOURCE_AFFIRMING_NOTHING, "untrusted-verified"),
    );

    expect(throughUntrusted.outcome).toBe("refused-in-the-browser");
    await linkMailedTo(address, mailsAlreadyThere);
    expect(await mailsSince(address, mailsAlreadyThere)).toHaveLength(1);
    expect(JSON.stringify(throughUntrusted)).not.toContain(person);
  });

  it("joins whoever answers that mail to the Person holding the address", async () => {
    // A fresh Identity per run, because an Identity that joined a Person once
    // never meets this flow again (`mock-identity-source/README.md`).
    //
    // Unaffirmed by the source not being trusted rather than by the claim:
    // one username cannot carry both, because the Person has to be made at
    // this address first, through a source the Broker does affirm. The
    // condition reads the two facts as one, and the cases above cover the
    // claim.
    const newcomer = aNewcomerWhoseAddressIsAffirmed();
    const person = await personFrom(newcomer.through(AFFIRMING_SOURCE_A));
    const mailsAlreadyThere = await mailsTo(newcomer.address);

    const browser = new Browser();
    const waiting = await attempt(CONFIDENTIAL_CLIENT, {
      browser,
      ...newcomer.through(SOURCE_AFFIRMING_NOTHING),
    });

    expect(waiting.outcome).toBe("refused-in-the-browser");

    await follow(
      browser,
      await browser.get(
        await linkMailedTo(newcomer.address, mailsAlreadyThere),
      ),
      CONFIDENTIAL_CLIENT,
    );

    const joined = await authenticate(
      CONFIDENTIAL_CLIENT,
      newcomer.through(SOURCE_AFFIRMING_NOTHING),
    );

    expect(joined.claims.sub).toBe(person);

    // And the Person kept the address. `WithholdUnverifiedEmail` runs on this
    // path too, and a Person it took the address off would still pass the
    // line above, because the link is by Identity. A third source, which joins
    // by address, reads it.
    const byAddress = await authenticate(
      CONFIDENTIAL_CLIENT,
      newcomer.through(AFFIRMING_SOURCE_B),
    );

    expect(byAddress.claims.sub).toBe(person);
  });

  it("leaves both of them where they were when the mail goes unanswered", async () => {
    // Two ways this could go wrong at once. A join that did not wait for the
    // click would hand the account over; and a Person whose address somebody
    // arrived badly at must still be able to sign in, or arriving badly often
    // enough is a way to lock them out.
    const person = await personArrivingWithAVerifiedEmail("takeover-verified");

    await attempt(
      CONFIDENTIAL_CLIENT,
      arriving(AFFIRMING_SOURCE_B, "takeover-unverified"),
    );
    const afterwards = await authenticate(
      CONFIDENTIAL_CLIENT,
      arriving(AFFIRMING_SOURCE_A, "takeover-verified"),
    );
    // The arrival that was mailed, coming back without having clicked: asked
    // again rather than let in, because it is still nobody.
    const unanswered = await attempt(
      CONFIDENTIAL_CLIENT,
      arriving(AFFIRMING_SOURCE_B, "takeover-unverified"),
    );

    expect(afterwards.claims.sub).toBe(person);
    expect(unanswered.outcome).toBe("refused-in-the-browser");
    expect(JSON.stringify(unanswered)).not.toContain(person);
  });

  /**
   * The reported advisory. Address from userinfo, `email_verified` from the ID
   * token — two different addresses, one verdict. So a source can verify one
   * address and hand over another:
   *
   *     ID token   advisory-decoy@mock.test   verified
   *     userinfo   advisory@mock.test         unverified
   *     joined     the Person at advisory@    <- the takeover
   *
   * `docs/notes/2026-11-23-trust-email-and-userinfo.md` says which Keycloak
   * versions have this defect, and `broker/Dockerfile` gives the floor of the
   * pin.
   */
  it.each([
    {
      what: "an address from userinfo, verified only in the ID token for another",
      through: AFFIRMING_SOURCE_B,
      identity: "advisory-split",
    },
    {
      what: "the same, with names in the ID token",
      through: AFFIRMING_SOURCE_ASKING_FOR_NAMES,
      identity: "advisory-split-named",
    },
    {
      what: "an address from userinfo that says nothing about verifying it",
      through: AFFIRMING_SOURCE_B,
      identity: "advisory-silent",
    },
  ] as const)("mails $what", async ({ through, identity }) => {
    const person = await personArrivingWithAVerifiedEmail("advisory-verified");
    const address = addressOf("advisory-verified");
    // Baseline rather than zero: all three cases arrive at this one address,
    // so each adds a mail to the ones before it.
    const mailsAlreadyThere = await mailsTo(address);

    const split = await attempt(
      CONFIDENTIAL_CLIENT,
      arriving(through, identity),
    );

    expect(split.outcome).toBe("refused-in-the-browser");
    expect(JSON.stringify(split)).not.toContain(person);
    await linkMailedTo(address, mailsAlreadyThere);
    expect(await mailsSince(address, mailsAlreadyThere)).toHaveLength(1);
  });

  /**
   * An address typed on the review page over the one a trusted source
   * affirmed: ADR-0004, "A verdict is about the address its source sent"
   * (`issue #182`). The claim is true and the source is trusted, and the
   * address is still nobody's.
   */
  it("mails an address typed over the one its source affirmed", async () => {
    const holder = aNewcomerWhoseAddressIsAffirmed();
    const person = await personFrom(holder.through(AFFIRMING_SOURCE_A));
    const arrival = aNewcomerWhoseAffirmedAddressIsUnusable();

    const typed = await attempt(
      CONFIDENTIAL_CLIENT,
      arrival({ through: AFFIRMING_SOURCE_B, typesOnReview: holder.address }),
    );

    expect(typed.outcome).toBe("refused-in-the-browser");
    expect(JSON.stringify(typed)).not.toContain(person);
    await linkMailedTo(holder.address);
    expect(await mailCountTo(holder.address)).toBe(1);
  });

  /**
   * The review page reached the other way, the one `issue #182` reports: the
   * source sends no address, so `email` is required and empty, and the arrival
   * types one a Person holds. No verdict arrived, so what this case holds is
   * only the mail: ADR-0004, "Nothing in the flow is a closed door".
   */
  it("mails an address typed by an arrival whose source sent none", async () => {
    const holder = aNewcomerWhoseAddressIsAffirmed();
    const person = await personFrom(holder.through(AFFIRMING_SOURCE_A));
    const arrival = aNewcomerWhoseSourceSendsNoAddress();

    const typed = await attempt(
      CONFIDENTIAL_CLIENT,
      arrival({
        through: AFFIRMING_SOURCE_SENDING_NO_ADDRESS,
        typesOnReview: holder.address,
      }),
    );

    expect(typed.outcome).toBe("refused-in-the-browser");
    // Told what happened, not blamed: a mail could arrive and the page still
    // be the one about credentials, which is what `issue #182` reports.
    expect(whatThePersonWasTold(typed)).toContain(
      "You need to verify your email address",
    );
    expect(JSON.stringify(typed)).not.toContain(person);
    await linkMailedTo(holder.address);
    expect(await mailCountTo(holder.address)).toBe(1);
  });

  it("joins an address typed over an affirmed one to its Person once the mail is answered", async () => {
    const holder = aNewcomerWhoseAddressIsAffirmed();
    const person = await personFrom(holder.through(AFFIRMING_SOURCE_A));
    const arrival = aNewcomerWhoseAffirmedAddressIsUnusable();
    const browser = new Browser();

    const waiting = await attempt(CONFIDENTIAL_CLIENT, {
      browser,
      ...arrival({
        through: AFFIRMING_SOURCE_B,
        typesOnReview: holder.address,
      }),
    });

    expect(waiting.outcome).toBe("refused-in-the-browser");

    await follow(
      browser,
      await browser.get(await linkMailedTo(holder.address)),
      CONFIDENTIAL_CLIENT,
    );

    // Nothing to type this time: the Identity is linked now, so Keycloak
    // shows no review page.
    const joined = await authenticate(
      CONFIDENTIAL_CLIENT,
      arrival({ through: AFFIRMING_SOURCE_B }),
    );

    expect(joined.claims.sub).toBe(person);
  });
});

describe("a Verified Email joins the Person that holds it", () => {
  it("gives one Person Identifier to the same address through two sources", async () => {
    // What the rule above must not have cost: an enforcement that asked
    // everyone for a mail, or turned them away, would pass every case above
    // (`issue #25`).
    const person = await personArrivingWithAVerifiedEmail("merge-verified");

    const second = await authenticate(
      CONFIDENTIAL_CLIENT,
      arriving(AFFIRMING_SOURCE_B, "merge-verified"),
    );

    expect(second.claims.sub).toBe(person);
  });

  it("shows a Brokered App the same Person whichever Identity they arrive with", async () => {
    const throughA = await whoTheAppSees(
      arriving(AFFIRMING_SOURCE_A, "merge-verified"),
    );
    const throughB = await whoTheAppSees(
      arriving(AFFIRMING_SOURCE_B, "merge-verified"),
    );

    expect(throughA.idToken).toMatchObject({
      sub: expect.stringMatching(PERSON_IDENTIFIER),
      email: addressOf("merge-verified"),
      email_verified: true,
    });
    expect(throughA.userinfo).toEqual(throughA.idToken);
    expect(throughB).toEqual(throughA);
  });

  it("asks the Person nothing in between", async () => {
    // A third page would be the Broker asking them to confirm the link, which
    // ADR-0004 gave up.
    await personArrivingWithAVerifiedEmail("merge-verified");

    const { asked } = await authenticate(
      CONFIDENTIAL_CLIENT,
      arriving(AFFIRMING_SOURCE_B, "merge-verified"),
    );

    expect(asked.map((page) => page.kind)).toEqual([
      "choose-source",
      "sign-in",
    ]);
  });
});

/** ADR-0004, Consequences: two addresses are two Persons. */
describe("two Verified Emails are two Persons", () => {
  it("gives each address its own Person Identifier, and offers to join neither", async () => {
    const one = aNewcomerWhoseAddressIsAffirmed();
    const other = aNewcomerWhoseAddressIsAffirmed();
    // Driven through `authenticate` rather than `personFrom` so that the two
    // arrivals that make these Persons are read for an offer as well.
    const atOne = await authenticate(
      CONFIDENTIAL_CLIENT,
      one.through(AFFIRMING_SOURCE_A),
    );
    const atOther = await authenticate(
      CONFIDENTIAL_CLIENT,
      other.through(AFFIRMING_SOURCE_A),
    );
    const personAtOne = atOne.claims.sub;
    const personAtOther = atOther.claims.sub;

    const oneAgain = await authenticate(
      CONFIDENTIAL_CLIENT,
      one.through(AFFIRMING_SOURCE_B),
    );
    const otherAgain = await authenticate(
      CONFIDENTIAL_CLIENT,
      other.through(AFFIRMING_SOURCE_B),
    );

    expect(personAtOne).toMatch(PERSON_IDENTIFIER);
    expect(personAtOther).toMatch(PERSON_IDENTIFIER);
    expect(personAtOther).not.toBe(personAtOne);
    // Each address joined its own Person through the second source. Without
    // this the case would pass with merging switched off, where every arrival
    // is a Person of its own.
    expect(oneAgain.claims.sub).toBe(personAtOne);
    expect(otherAgain.claims.sub).toBe(personAtOther);
    // And none of the four was offered a join. Read off the pages rather than
    // counted, for two reasons. A first arrival is also shown terms and
    // consent, so its page count says nothing about an offer. And a page the
    // harness cannot name makes `authenticate` throw, so a count catches an
    // offer only while `question()` fails to recognise one.
    for (const { asked } of [atOne, atOther, oneAgain, otherAgain]) {
      expect(asked.map((page) => page.html).join("\n")).not.toMatch(
        OFFERS_A_JOIN,
      );
    }
    // And nothing in between on the two arrivals that had a Person to be
    // offered: a page offering a join would be a third one.
    for (const { asked } of [oneAgain, otherAgain]) {
      expect(asked.map((page) => page.kind)).toEqual([
        "choose-source",
        "sign-in",
      ]);
    }
  });
});

/** Holds up the realm's `syncMode: IMPORT` (ADR-0004: the address is read once). */
describe("an Identity's address is read once, when it first arrives", () => {
  it("keeps the Person it first joined when its source later gives another Person's address", async () => {
    const identity = aRelocatingIdentity();
    const first = await authenticate(
      CONFIDENTIAL_CLIENT,
      identity.through(AFFIRMING_SOURCE_A, "first"),
    );
    // Somebody else at the address it is about to move to. Through another
    // source, because the first one is already linked to the Person above.
    const holding = await authenticate(
      CONFIDENTIAL_CLIENT,
      identity.through(AFFIRMING_SOURCE_B, "second"),
    );
    const holder = holding.claims.sub;

    const moved = await authenticate(
      CONFIDENTIAL_CLIENT,
      identity.through(AFFIRMING_SOURCE_A, "second"),
    );
    const holderAgain = await personFrom(
      identity.through(AFFIRMING_SOURCE_B, "second"),
    );

    expect(holder).toMatch(PERSON_IDENTIFIER);
    expect(holder).not.toBe(first.claims.sub);
    // And that Person really holds the address the Identity is about to give.
    // Without this the case passes on there being nothing to move onto: a
    // Broker that stored no address here would leave every line below standing
    // while proving none of them.
    expect(holding.claims.email).toBe(identity.address("second"));
    expect(moved.claims.sub).toBe(first.claims.sub);
    expect(moved.claims.email).toBe(identity.address("first"));
    expect(holderAgain).toBe(holder);
    // And the address it first arrived with still joins its Person. Without
    // this the case would pass with merging switched off.
    const joined = await personFrom(
      identity.through(AFFIRMING_SOURCE_ASKING_FOR_NAMES, "first"),
    );

    expect(joined).toBe(first.claims.sub);
  });
});

/** ADR-0004, "An Identity does not bring an address its source did not affirm" (`issue #88`). */
describe("a Person is never created at an address nobody affirmed", () => {
  it("lets the holder of an address in, whoever arrived at it first", async () => {
    // The lockout ADR-0004 refuses in place of the takeover: any enforcement
    // has to survive this case.
    await takeTheAddressFirst("lockout-untrusted");

    const genuine = await personArrivingWithAVerifiedEmail("lockout-verified");

    expect(genuine).toMatch(PERSON_IDENTIFIER);
  });

  it("does not hand the holder of an address to whoever arrived at it first", async () => {
    await takeTheAddressFirst("squat-untrusted");

    const genuine = await personArrivingWithAVerifiedEmail("squat-verified");

    const squatter = await takeTheAddressFirst("squat-untrusted");

    expect(JSON.stringify(squatter)).not.toContain(genuine);
    // And left where the rule leaves them: on a Person of their own, with the
    // Broker asking for an address it will confirm itself. Without this, a
    // retry that broke for any other reason would satisfy the line above.
    expect(whatThePersonWasTold(squatter)).toContain("Asks for field: email");
  });

  it("does not hand the holder of an address to whoever arrived first with a silent userinfo", async () => {
    // A source the Broker trusts, whose ID token says unverified and whose
    // userinfo gives the address with no verdict. Left to Keycloak, that
    // Person is stored verified; only our condition, reading the missing
    // verdict as unaffirmed, keeps the address off them
    // (`docs/notes/2026-11-23-trust-email-and-userinfo.md`).
    await takeTheAddressSilently("silent-squat");

    const genuine = await personArrivingWithAVerifiedEmail(
      "silent-squat-verified",
    );

    const squatter = await takeTheAddressSilently("silent-squat");

    expect(JSON.stringify(squatter)).not.toContain(genuine);
    expect(whatThePersonWasTold(squatter)).toContain("Asks for field: email");
  });

  it("does not hand the holder of an address to whoever typed it on the review page", async () => {
    // The create half of `issue #182`: ADR-0004, "A verdict is about the
    // address its source sent".
    const holder = aNewcomerWhoseAddressIsAffirmed();
    const arrival = aNewcomerWhoseAffirmedAddressIsUnusable();

    // Typed before anybody holds the address, so no Person is there to join
    // and this is the create path.
    const squatter = await attempt(
      CONFIDENTIAL_CLIENT,
      arrival({ through: AFFIRMING_SOURCE_B, typesOnReview: holder.address }),
    );

    expect(whatThePersonWasTold(squatter)).toContain("Asks for field: email");
    expect(await mailCountTo(holder.address)).toBe(0);

    const genuine = await personFrom(holder.through(AFFIRMING_SOURCE_A));

    expect(JSON.stringify(squatter)).not.toContain(genuine);
  });

  it("gives a Person of their own to an arrival its source affirmed nothing about, once the Broker's mail is answered", async () => {
    // Without this case the rule above would be satisfied by turning every
    // such arrival away. ADR-0004: the Broker asks for an address and
    // confirms it itself.
    const address = `${randomUUID()}@newcomer.test`;
    const browser = new Browser();
    const newcomer = aNewcomerArriving(SOURCE_AFFIRMING_NOTHING, address);

    const waiting = await attempt(CONFIDENTIAL_CLIENT, {
      browser,
      ...newcomer,
    });

    // Asked, not taken. The dialogue stops on a page of the Broker's, so no
    // Brokered App has heard of this Person, and the address is nobody's
    // until the mailbox answers.
    expect(waiting.outcome).toBe("refused-in-the-browser");
    expect(await mailCountTo(address)).toBe(1);

    await follow(
      browser,
      await browser.get(await linkMailedTo(address)),
      CONFIDENTIAL_CLIENT,
    );

    // And now they are a Person like any other: the sign-in that could not
    // finish a moment ago reaches a Brokered App.
    const { claims } = await authenticate(CONFIDENTIAL_CLIENT, {
      as: newcomer.as,
    });

    expect(claims.sub).toMatch(PERSON_IDENTIFIER);
  });
});

/**
 * A registration abandoned at somebody else's address: ADR-0004, "The Broker's
 * own registration is the third place this rule is applied" (`issue #148`).
 *
 * **It is no takeover**: the registered Person cannot set a password without
 * the mailbox, which is the victim's. These cases read what it costs the
 * victim: the address, a confirmation they should never be asked for, and a
 * pending action of an account somebody else abandoned.
 */
describe("a registration nobody confirmed keeps no address against a verified arrival", () => {
  it("gives the address, and a Person of their own, to the arrival its source affirmed", async () => {
    const newcomer = aNewcomerWhoseAddressIsAffirmed();
    // Registered at the address this Identity is about to arrive at, and
    // abandoned: the mail is waited for, because the next lines count mails,
    // and never opened.
    await register(CONFIDENTIAL_CLIENT, newcomer.address);
    await linkMailedTo(newcomer.address);

    const arrival = await authenticate(
      CONFIDENTIAL_CLIENT,
      newcomer.through(AFFIRMING_SOURCE_A),
    );

    // Affirmed, so not the registration's Person: theirs stays unverified
    // until somebody answers its mail.
    expect(arrival.claims).toMatchObject({
      sub: expect.stringMatching(PERSON_IDENTIFIER),
      email: newcomer.address,
      email_verified: true,
    });
    // Terms because this Person is new, consent because they are new to this
    // application. A fifth page would be one of the two symptoms `issue #148`
    // reports: confirming an address their own source affirmed, or choosing a
    // password for an account they never opened.
    expect(arrival.asked.map((page) => page.kind)).toEqual([
      "choose-source",
      "sign-in",
      "terms",
      "consent",
    ]);
    // And no second mail: taking the address off a Person sends nothing,
    // because Keycloak asks them for one the next time they authenticate.
    expect(await mailCountTo(newcomer.address)).toBe(1);

    // The address is theirs rather than withheld from them: the same Identity
    // through a second affirming source is joined to them by it. Without this
    // the case would pass on a Person created at no address, which is the
    // other thing the Broker does with an address nobody affirmed.
    const byAddress = await authenticate(
      CONFIDENTIAL_CLIENT,
      newcomer.through(AFFIRMING_SOURCE_B),
    );

    expect(byAddress.claims.sub).toBe(arrival.claims.sub);
  });

  it("leaves that registration no way back to the address", async () => {
    // Whoever registered still holds the link the Broker mailed. Answering it
    // late must give them neither the Person who now holds the address nor
    // the address back.
    const newcomer = aNewcomerWhoseAddressIsAffirmed();
    const { browser } = await register(CONFIDENTIAL_CLIENT, newcomer.address);
    const link = await linkMailedTo(newcomer.address);

    const person = await personFrom(newcomer.through(AFFIRMING_SOURCE_A));

    const late = await follow(
      browser,
      await browser.get(link),
      CONFIDENTIAL_CLIENT,
    );

    // Left on a page of the Broker's: no code, so no application ever hears of
    // that Person, and no password form, so the registration cannot be
    // finished at an address it no longer holds.
    expect(late.at).toBe("a page");
    expect(
      late.at === "a page" &&
        formsOn(late.page).some((form) => "password-new" in form.fields),
    ).toBe(false);
    expect(await personFrom(newcomer.through(AFFIRMING_SOURCE_B))).toBe(person);
  });
});

/**
 * An arrival whose source affirms no address, at the address of an abandoned
 * registration: ADR-0004, "What such a Person absorbs is an arrival the Broker
 * has to mail" (`issue #316`).
 *
 * **Which Person they become is not what these cases are about**, and neither
 * case below asserts it. What the Broker owes them is a sign-in that asks for
 * nothing the registration left behind, and an address it has just confirmed.
 */
describe("a registration nobody confirmed hands a mail-confirmed arrival nothing", () => {
  it("asks whoever answers the mail for neither the address again nor a password", async () => {
    // Registered and abandoned. Its mail is waited for and marked, so the link
    // read below is the one sent after that mark. Its own link is never
    // followed.
    const address = `${randomUUID()}@abandoned-registration.test`;
    await register(CONFIDENTIAL_CLIENT, address);
    await linkMailedTo(address);
    const registrationsOwnMail = await mailsTo(address);

    const arrival = aNewcomerWhoseSourceSendsNoAddress();
    const browser = new Browser();
    const held = await attempt(CONFIDENTIAL_CLIENT, {
      browser,
      ...arrival({
        through: AFFIRMING_SOURCE_SENDING_NO_ADDRESS,
        typesOnReview: address,
      }),
    });

    expect(held.outcome).toBe("refused-in-the-browser");

    const answered = await follow(
      browser,
      await browser.get(await linkMailedTo(address, registrationsOwnMail)),
      CONFIDENTIAL_CLIENT,
    );

    // The terms, as for any new Person, and nothing the registration left.
    // Without the clearing this page is the registration's pending
    // `VERIFY_EMAIL` ("You need to verify your email address"), which mails a
    // third time, with `UPDATE_PASSWORD` behind it. The text is asserted
    // first, so that this failure quotes the page.
    expect(answered.at).toBe("a page");
    const afterTheClick = answered.at === "a page" ? answered.page : undefined;
    expect(afterTheClick && readableTextOf(afterTheClick.html)).not.toContain(
      "verify your email address",
    );
    // And read for what it *is* as well, because a page that broke for any
    // other reason satisfies the line above while asking the arrival nothing.
    const formsAfterTheClick = afterTheClick ? formsOn(afterTheClick) : [];
    expect(afterTheClick && termsFormOn(afterTheClick)).toBeDefined();
    expect(
      formsAfterTheClick.some((form) => "password-new" in form.fields),
    ).toBe(false);
    expect(await mailCountTo(address)).toBe(2);

    // And the flow finishes, with the four pages any new arrival is shown: the
    // terms were left unanswered above. A fifth would be one of the two the
    // registration left.
    const signedIn = await authenticate(
      CONFIDENTIAL_CLIENT,
      arrival({ through: AFFIRMING_SOURCE_SENDING_NO_ADDRESS }),
    );

    expect(signedIn.asked.map((page) => page.kind)).toEqual([
      "choose-source",
      "sign-in",
      "terms",
      "consent",
    ]);
    // Left unaffirmed, the Person would meet `VERIFY_EMAIL` again on this very
    // sign-in, so this line keeps the one above from being true only the
    // first time.
    expect(signedIn.claims).toMatchObject({
      sub: expect.stringMatching(PERSON_IDENTIFIER),
      email: address,
      email_verified: true,
    });
    expect(await mailCountTo(address)).toBe(2);
  });

  it("writes nothing when that mail is answered after the address has moved", async () => {
    // The Person the clearing above would be wrong for, and the only one this
    // realm makes: `citsci-free-an-unaffirmed-address` empties the
    // registration between the mail and the click, and leaves the
    // `UPDATE_EMAIL` that asks them for an address. Keycloak's check on the
    // action token refuses the click, not our code (`ConfirmAddressByMail`).
    // So this case goes red on a Keycloak upgrade that stops refusing.
    const holder = aNewcomerWhoseAddressIsAffirmed();
    await register(CONFIDENTIAL_CLIENT, holder.address);
    await linkMailedTo(holder.address);
    const registrationsOwnMail = await mailsTo(holder.address);

    const arrival = aNewcomerWhoseSourceSendsNoAddress();
    const browser = new Browser();
    await attempt(CONFIDENTIAL_CLIENT, {
      browser,
      ...arrival({
        through: AFFIRMING_SOURCE_SENDING_NO_ADDRESS,
        typesOnReview: holder.address,
      }),
    });
    const link = await linkMailedTo(holder.address, registrationsOwnMail);

    // The address moves before the click: this Identity's own source affirms
    // it, which is the arrival `issue #148` gives it to.
    const moved = await personFrom(holder.through(AFFIRMING_SOURCE_A));

    const late = await follow(
      browser,
      await browser.get(link),
      CONFIDENTIAL_CLIENT,
    );

    // Refused on a page of the Broker's, so no application hears of anybody.
    expect(late.at).toBe("a page");
    expect(late.at === "a page" && readableTextOf(late.page.html)).toContain(
      "Invalid email address",
    );
    // And the Person who holds the address is the arrival that took it, not
    // whoever clicked: without this the case would pass on the click simply
    // having failed for some other reason.
    expect(await personFrom(holder.through(AFFIRMING_SOURCE_B))).toBe(moved);
    // No third mail: the refusal sends none either.
    expect(await mailCountTo(holder.address)).toBe(2);
  });
});

/**
 * ADR-0004, "What a Brokered App does with the address it receives", read
 * where an application reads it. No application checks the address itself
 * (`issue #119`), so these cases are all that holds the promise. A refresh
 * enters no authentication flow: the next `describe` holds that half.
 */
describe("no authentication flow hands a Brokered App an address nobody affirmed", () => {
  it("affirms an address its own source affirmed, in every place", async () => {
    const newcomer = aNewcomerWhoseAddressIsAffirmed();

    const { places } = await everyPlace(
      CONFIDENTIAL_CLIENT,
      newcomer.through(AFFIRMING_SOURCE_A),
    );

    for (const [place, body] of places) {
      expect(body.email, `email in ${place}`).toBe(newcomer.address);
      expect(body.email_verified, `email_verified in ${place}`).toBe(true);
    }
  });

  it("affirms an address the Broker confirmed itself, in every place", async () => {
    // The other way an address becomes affirmed, and the one `issue #119` was
    // opened about.
    const address = `${randomUUID()}@affirmed-by-the-broker.test`;
    const browser = new Browser();
    const newcomer = aNewcomerArriving(SOURCE_AFFIRMING_NOTHING, address);
    const held = await attempt(CONFIDENTIAL_CLIENT, { browser, ...newcomer });
    expect(held.outcome).toBe("refused-in-the-browser");
    await follow(
      browser,
      await browser.get(await linkMailedTo(address)),
      CONFIDENTIAL_CLIENT,
    );

    const { places } = await everyPlace(CONFIDENTIAL_CLIENT, {
      as: newcomer.as,
    });

    for (const [place, body] of places) {
      expect(body.email, `email in ${place}`).toBe(address);
      expect(body.email_verified, `email_verified in ${place}`).toBe(true);
    }
  });
});

/** The refresh half (`issue #255`): ADR-0004, "The refresh is held by ending the session". */
describe("a refresh hands no Brokered App an address nobody affirmed", () => {
  it("leaves no session to refresh on once an administrator unaffirms the address", async () => {
    const newcomer = aNewcomerWhoseAddressIsAffirmed();
    const { accessToken, refreshToken } = await authenticate(
      CONFIDENTIAL_CLIENT,
      newcomer.through(AFFIRMING_SOURCE_A),
    );

    await writeAsAnAdministrator(newcomer.address, { emailVerified: false });

    const refreshed = await refresh(CONFIDENTIAL_CLIENT, refreshToken);
    expect(refreshed.body.error ?? "tokens issued").toBe("invalid_grant");
    // Userinfo and introspection read the Person as they are now, so a live
    // access token would say `false` in both even with the refresh refused.
    expect((await userinfo(accessToken)).status).toBe(401);
    expect(
      (await introspect(CONFIDENTIAL_CLIENT, accessToken)).body.active,
    ).toBe(false);
  });

  it("leaves the session alone when the write leaves the address affirmed", async () => {
    // Without this, ending every session on every write would pass the case
    // above, and an administrator correcting a name would sign the Person out
    // of every application.
    const newcomer = aNewcomerWhoseAddressIsAffirmed();
    const { accessToken, refreshToken } = await authenticate(
      CONFIDENTIAL_CLIENT,
      newcomer.through(AFFIRMING_SOURCE_A),
    );

    await writeAsAnAdministrator(newcomer.address, { firstName: "Renamed" });

    expect(
      (await introspect(CONFIDENTIAL_CLIENT, accessToken)).body.active,
    ).toBe(true);

    const refreshed = await refresh(CONFIDENTIAL_CLIENT, refreshToken);
    expect(refreshed.body.error).toBeUndefined();
    const claims = await verifyIdToken(
      refreshed.body.id_token ?? "",
      CONFIDENTIAL_CLIENT,
    );
    expect(claims.email).toBe(newcomer.address);
    expect(claims.email_verified).toBe(true);
  });
});
