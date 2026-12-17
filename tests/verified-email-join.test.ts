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
 * Arrive at an address a Person already holds and you become that Person: with
 * nothing asked, if the source you came from verified the address, and once
 * you have answered the Broker's mail if it did not (ADR-0004).
 *
 * **What stands between those two is the point.** Nothing in Keycloak asks the
 * question for free: the authenticator that performs the join reads the
 * address and never `email_verified`, so an Identity arriving with somebody
 * else's unverified address would simply become them — register somewhere that
 * checks nothing, wait for its owner to arrive. So what these cases are really
 * holding up is `broker/verified-email/` and the realm's `citsci first broker
 * login` flow. Take away either and they go red.
 *
 * Each case makes its own Person at an address of its own: the suite shares one
 * Broker, and a Person outlives the case that created them.
 */

/** What the Broker showed the Person. A flow that ended anywhere else says so,
 *  so a case asserting on the wording fails by naming what happened instead. */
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

/** Somebody taking an address at a source whose word on one the Broker does not
 *  take. Whatever the Broker gives them, it must not be the address. */
const takeTheAddressFirst = (identity: MockIdentity) =>
  attempt(CONFIDENTIAL_CLIENT, arriving(SOURCE_AFFIRMING_NOTHING, identity));

/** The same, but through a source the Broker trusts — one whose userinfo
 *  hands over an address with no verdict attached. */
const takeTheAddressSilently = (identity: MockIdentity) =>
  attempt(CONFIDENTIAL_CLIENT, arriving(AFFIRMING_SOURCE_B, identity));

/** The Person an arrival that should work comes back as. */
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

/** That, in the ID token and in userinfo. */
async function whoTheAppSees(arrival: AttemptOptions) {
  const { claims, accessToken } = await authenticate(
    CONFIDENTIAL_CLIENT,
    arrival,
  );
  const { body } = await userinfo(accessToken);
  return { idToken: thePersonIn(claims), userinfo: thePersonIn(body) };
}

/** A Person whose address was verified by their own Identity Source — the only
 *  kind the Broker joins an Identity to with nothing asked. */
const personArrivingWithAVerifiedEmail = (
  identity: MockIdentity,
): Promise<string> => personFrom(arriving(AFFIRMING_SOURCE_A, identity));

/**
 * The arrival this subflow holds back used to be turned away, told the service
 * it came from had not confirmed the address (`issue #149`). The mail is what
 * replaces that: ADR-0004 has already accepted that whoever reads a mailbox
 * can become its Person, so asking the mailbox adds no risk the decision has
 * not taken, and it turns the last closed door into the Person's own account.
 *
 * **A mail arriving is how these cases know the Broker stopped the join.** The
 * page saying so is Keycloak's own wording, and the flow could stop on a page
 * for reasons that have nothing to do with this rule — a missing `nonce`, for
 * instance. Nothing but this rule mails the address.
 */
describe("an unverified address joins no existing Person until its mail is answered", () => {
  it("mails an Identity whose own source does not affirm its address", async () => {
    const person = await personArrivingWithAVerifiedEmail("takeover-verified");
    const address = addressOf("takeover-unverified");
    const mailsAlreadyThere = await mailsTo(address);

    // The same address, from a source that verifies addresses in general and
    // did not verify this one.
    const takeover = await attempt(
      CONFIDENTIAL_CLIENT,
      arriving(AFFIRMING_SOURCE_B, "takeover-unverified"),
    );

    // The dialogue stops on a page of the Broker's, and a mail is on its way
    // to the address itself. Waited for: the Broker sends it inside the
    // request that ended there, so counting straight away races the catcher.
    expect(takeover.outcome).toBe("refused-in-the-browser");
    await linkMailedTo(address, mailsAlreadyThere);
    expect(await mailsSince(address, mailsAlreadyThere)).toHaveLength(1);
    // And nothing of that Person came back: no identifier, no token, no data.
    expect(JSON.stringify(takeover)).not.toContain(person);
  });

  it("mails an affirmed address when the Broker does not trust that source", async () => {
    // Trusting a source's word on addresses is one decision about one operator,
    // so it is set per source and never on the realm. A source nobody decided
    // to trust verifies nothing, whatever its claims say.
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
    // What the mail is for, and the only case here that finishes the join. A
    // fresh Identity per run, because an Identity that joined a Person once
    // never meets this flow again: `mock-identity-source/README.md` says why
    // that is the one thing the fixed Identities above cannot stage.
    //
    // Unaffirmed here by the source not being trusted rather than by the
    // claim, because one username cannot carry both: the Person has to be made
    // at this address first, and that takes an arrival the Broker does affirm.
    // The condition reads the two facts as one, and the cases above cover the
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

    // Answered, in the browser the Broker asked from.
    await follow(
      browser,
      await browser.get(
        await linkMailedTo(newcomer.address, mailsAlreadyThere),
      ),
      CONFIDENTIAL_CLIENT,
    );

    // And now that Identity is one of this Person's: arriving through the
    // source that affirmed nothing reaches the Person who holds the address,
    // which is what the whole project is for.
    const joined = await authenticate(
      CONFIDENTIAL_CLIENT,
      newcomer.through(SOURCE_AFFIRMING_NOTHING),
    );

    expect(joined.claims.sub).toBe(person);

    // And the Person kept the address. `WithholdUnverifiedEmail` runs on this
    // path too, and taking the address off the Person it just joined would
    // leave the line above passing: the link is by Identity, not by address.
    // A third source affirming the same address is what reads it.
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
   * Every arrival below is that shape, and each is mailed rather than joined.
   * `docs/notes/2026-11-23-trust-email-and-userinfo.md` says which versions
   * have this defect. `broker/Dockerfile` pins a version above them, and its
   * comment gives the lowest version we may pin.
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
   * The same two addresses and one verdict, reached from the other side: the
   * review page. Nothing on it edits `email_verified`, so an arrival that
   * types a held address carries a trusted source's `true` about the address
   * it is no longer arriving at. Read on its own that `true` affirms whatever
   * was typed, and the join ran with nothing asked (`issue #182`).
   *
   * Both cases arrive through a source the Broker **does** trust, which is
   * what makes them different from every case above: the claim is true, the
   * source is trusted, and the address is still nobody's.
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
   * The same page reached the other way, and the one the body of `issue #182`
   * reports: the source sends no address, so `email` is required and empty,
   * and the arrival types one a Person holds. No verdict is involved here —
   * nothing arrived to carry one — so what this case holds up is only the
   * mail. Keycloak's own authenticator declines to send for an address changed
   * on that page, the one authenticator behind the condition was then
   * ATTEMPTED, and the Person read "Invalid username or password".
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
    // The second half of what the issue asks for: told what happened, not
    // blamed. This is the one case that asserts the wording, because the
    // wording is the symptom the issue reports — a mail could arrive and the
    // page still be the one about credentials.
    expect(whatThePersonWasTold(typed)).toContain(
      "You need to verify your email address",
    );
    expect(JSON.stringify(typed)).not.toContain(person);
    await linkMailedTo(holder.address);
    expect(await mailCountTo(holder.address)).toBe(1);
  });

  it("joins it to that Person once the mail is answered", async () => {
    // What the mail is for, on this path. Without it the subflow holds an
    // arrival back and has nowhere to put it: Keycloak's own mail declines to
    // send when the address was changed on the review page, the one
    // authenticator behind the condition is then ATTEMPTED, and a REQUIRED
    // subflow with no sibling fails. The Person read "Invalid username or
    // password", about an address that was somebody else's.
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

    // Arriving again with nothing to type: this Identity has met the Broker
    // now, so the review page is behind it and the Person it reaches is the
    // one that answered.
    const joined = await authenticate(
      CONFIDENTIAL_CLIENT,
      arrival({ through: AFFIRMING_SOURCE_B }),
    );

    expect(joined.claims.sub).toBe(person);
  });
});

describe("a Verified Email joins the Person that holds it", () => {
  it("gives one Person Identifier to the same address through two sources", async () => {
    // What the project exists to demonstrate, and what the rule above must not
    // have cost. An enforcement that asked everyone for a mail, or turned them
    // away, would pass every case above (issue #25).
    //
    // The earlier harness asserted the opposite: that linking by email does
    // not happen. The spec has this case replace that test, inverted, rather
    // than delete it. Its repository is gone, so this is written from what
    // the test named, not copied. Do not remove it: it is the case's name.
    const person = await personArrivingWithAVerifiedEmail("merge-verified");

    const second = await authenticate(
      CONFIDENTIAL_CLIENT,
      arriving(AFFIRMING_SOURCE_B, "merge-verified"),
    );

    expect(second.claims.sub).toBe(person);
  });

  it("shows a Brokered App the same Person whichever Identity they arrive with", async () => {
    // Roles stay in each Brokered App, keyed on what it is told here. So what
    // the Person can do there is the same through either source only if this
    // is.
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
    // Two pages: choosing the source, and signing in at it. A third one here
    // means the Broker started asking them to confirm the link, which is the
    // thing this design gave up in order to ship.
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

/**
 * The limit ADR-0004 declares rather than hides: the address is what joins two
 * Identities, so two addresses are two Persons, and the Broker never offers to
 * join them.
 */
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
    // And none of the four was offered a join, the two that made these Persons
    // included: an offer here would be the Broker reading one address as the
    // other's.
    //
    // Read off the pages rather than counted, for two reasons. A count cannot
    // run on all four: a first arrival is a new Person, so the Broker asks
    // them to accept its terms and to consent, and the pages past the second
    // there are those and not an offer. And a count rests on this harness
    // rather than on the Broker — a page it cannot name leaves the dialogue
    // stuck and `authenticate` throws — so it catches an offer only while
    // `question()` fails to recognise one.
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

/**
 * The address joins an Identity to a Person once, when that Identity first
 * arrives. After that the Identity is the link, and what its source says about
 * the address later changes nothing: no Person changes, and no join happens
 * late. The realm's `syncMode: IMPORT` is what this holds up.
 */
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

/**
 * The mirror of the rule above, and why the rule is applied before the Broker
 * decides whether to create a Person or join one.
 *
 * Guarding the join alone leaves the same takeover working by arriving
 * *first*: take an address at a source that affirms nothing, and the genuine
 * holder's verified arrival lands on the Person you made (issue #88). Nothing in
 * Keycloak asks whether the Person being joined holds that address affirmed —
 * `idp-create-user-if-unique` matches on the address alone, exactly as
 * `idp-auto-link` does.
 */
describe("a Person is never created at an address nobody affirmed", () => {
  it("lets the holder of an address in, whoever arrived at it first", async () => {
    // Refusing the verified arrival instead would trade a takeover for a
    // lockout of the same victim: seed the Person, and the real holder of the
    // address can never sign in. That is not a fix, so this case is what any
    // enforcement has to survive.
    await takeTheAddressFirst("lockout-untrusted");

    const genuine = await personArrivingWithAVerifiedEmail("lockout-verified");

    expect(genuine).toMatch(PERSON_IDENTIFIER);
  });

  it("does not hand the holder of an address to whoever arrived at it first", async () => {
    await takeTheAddressFirst("squat-untrusted");

    const genuine = await personArrivingWithAVerifiedEmail("squat-verified");

    // Back through the source that affirmed nothing. Whatever the Broker gave
    // that arrival, it is not the Person who holds the address.
    const squatter = await takeTheAddressFirst("squat-untrusted");

    expect(JSON.stringify(squatter)).not.toContain(genuine);
    // And left where the rule leaves them: on a Person of their own, with the
    // Broker asking for an address it will confirm itself. Without this, a
    // retry that broke for any other reason would satisfy the line above.
    expect(whatThePersonWasTold(squatter)).toContain("Asks for field: email");
  });

  it("does not hand the holder of an address to whoever arrived first with a silent userinfo", async () => {
    // A source the Broker trusts, whose ID token says unverified and whose
    // userinfo gives the address without a verdict. Keycloak 26.8 loses the
    // verdict and would store the Person verified; only our condition, reading
    // the lost verdict as unaffirmed, keeps the address off them.
    // `docs/notes/2026-11-23-trust-email-and-userinfo.md` has the measurement.
    await takeTheAddressSilently("silent-squat");

    const genuine = await personArrivingWithAVerifiedEmail(
      "silent-squat-verified",
    );

    const squatter = await takeTheAddressSilently("silent-squat");

    expect(JSON.stringify(squatter)).not.toContain(genuine);
    expect(whatThePersonWasTold(squatter)).toContain("Asks for field: email");
  });

  it("does not hand the holder of an address to whoever typed it on the review page", async () => {
    // The create half of `issue #182`. A trusted source's verdict is about the
    // address that source sent, so a Person created at a typed one would
    // absorb the genuine holder's arrival later — the same takeover by
    // arriving first, through a page instead of a claim.
    const holder = aNewcomerWhoseAddressIsAffirmed();
    const arrival = aNewcomerWhoseAffirmedAddressIsUnusable();

    // Typed before anybody holds the address, so no Person is there to join
    // and this is the create path.
    const squatter = await attempt(
      CONFIDENTIAL_CLIENT,
      arrival({ through: AFFIRMING_SOURCE_B, typesOnReview: holder.address }),
    );

    // Asked for an address rather than given the one it typed, which is what
    // the Broker does with every address nobody affirmed.
    expect(whatThePersonWasTold(squatter)).toContain("Asks for field: email");
    expect(await mailCountTo(holder.address)).toBe(0);

    // And the genuine holder, whose own source affirms it, is a Person of
    // their own rather than that one.
    const genuine = await personFrom(holder.through(AFFIRMING_SOURCE_A));

    expect(JSON.stringify(squatter)).not.toContain(genuine);
  });

  it("gives a Person of their own to an arrival its source affirmed nothing about, once the Broker's mail is answered", async () => {
    // The other half of the rule, and what makes it something other than a
    // closed door: the Broker asks for an address and confirms it itself
    // (ADR-0004). Without this case the rule above would be satisfied by
    // turning every such Person away, which is what it used to do.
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

    // Answered, in the browser the Broker asked from.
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
 * Arriving first through the Broker's own front door, which is the one way in
 * that the rule above cannot reach: register a Local Credential at somebody
 * else's address and never answer the mail. Keycloak hangs the action token on
 * a user, so there is no registration without a Person, and that Person holds
 * the address with nobody having affirmed it
 * (`docs/notes/2026-11-20-withholding-an-unaffirmed-address.md`). The join then
 * reads the address as somebody's and hands the genuine holder's verified
 * arrival to it (`issue #148`).
 *
 * **It was never a takeover**, and that is why it stayed open as long as it
 * did: the registered Person holds no password and no way to set one without
 * the mailbox, which is the victim's. What it costs is the victim's too — the
 * address, a confirmation they should never be asked for, and a pending action
 * belonging to an account somebody else abandoned — and those are what these
 * cases read.
 *
 * The address moves to the arrival and the registration is asked for another
 * one. ADR-0004 holds why it is the address that moves, and what is left open
 * for an arrival the Broker has to mail instead.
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

    // Signed in holding the address, affirmed. The registration's Person is
    // not this one: theirs carries `email_verified` false until somebody
    // answers the mail, and nothing below asked anybody to.
    expect(arrival.claims).toMatchObject({
      sub: expect.stringMatching(PERSON_IDENTIFIER),
      email: newcomer.address,
      email_verified: true,
    });
    // Four pages: the source, its own sign-in form, the sign-in service's
    // terms, because this Person is new, and consent, because they are new to
    // this application. A fifth would be the Broker asking them to confirm an
    // address their own source affirmed, or to choose a password for an
    // account they never opened — the two symptoms the issue reports, and the
    // restart spends neither.
    expect(arrival.asked.map((page) => page.kind)).toEqual([
      "choose-source",
      "sign-in",
      "terms",
      "consent",
    ]);
    // And no second mail. Taking the address off a Person sends nothing: the
    // address it asks them for is asked for the next time they authenticate.
    // So the genuine holder pays nothing at all for the restart, and the
    // count ADR-0004 holds itself to is not exceeded.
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
    // The other side of the move, and what makes it something other than a
    // write nobody reads: whoever registered still holds the link the Broker
    // mailed, in the mailbox they chose. Answering it late must not hand them
    // the Person who now holds the address — nor the address back.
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
    // And the Person holding the address is still the one who arrived.
    expect(await personFrom(newcomer.through(AFFIRMING_SOURCE_B))).toBe(person);
  });
});

/**
 * The other arrival at that same abandoned registration, and the one the rule
 * above declines: its source affirms no address, so the Broker mails the one
 * it typed and joins it on the click. The address stays where it is — ADR-0004
 * holds why freeing it for this arrival is refused — so whoever answers the
 * mail becomes that registration's Person (`issue #316`).
 *
 * **Which Person they become is not what these cases are about**, and neither
 * case below asserts it. What the Broker owes them is a sign-in that asks for
 * nothing the registration left behind, and an address it has just confirmed.
 */
describe("a registration nobody confirmed hands a mail-confirmed arrival nothing", () => {
  it("asks whoever answers the mail for neither the address again nor a password", async () => {
    // Registered and abandoned, with its own mail waited for and then marked:
    // the counts below are relative to it, the link read after the click is
    // the one that arrives past that mark, and the link in it is never
    // followed.
    const address = `${randomUUID()}@abandoned-registration.test`;
    await register(CONFIDENTIAL_CLIENT, address);
    await linkMailedTo(address);
    const registrationsOwnMail = await mailsTo(address);

    // An arrival whose source sends no address at all, typing that one on the
    // review page: nobody affirmed what was typed, so the mail subflow holds
    // it back and mails the address itself.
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

    // Answered, in the browser the Broker asked from. The second mail to this
    // address and the last one: the registration's own was the first.
    const answered = await follow(
      browser,
      await browser.get(await linkMailedTo(address, registrationsOwnMail)),
      CONFIDENTIAL_CLIENT,
    );

    // The sign-in service's terms, as for any new Person, and nothing else the
    // registration left. Asserted on the page's text first, so that a run
    // against a Broker without the clearing fails by quoting what the arrival
    // was shown: "You need to verify your
    // email address to activate your account" — the registration's own
    // pending `VERIFY_EMAIL`, mailing the address a third time — with
    // `UPDATE_PASSWORD` waiting behind it.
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

    // And the flow finishes: four pages, the same four any new arrival through
    // an Identity Source is shown, the terms included because they were left
    // unanswered above. A fifth would be one of the two the registration left.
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
    // Holding the address, affirmed — by the Broker's own mail, which is the
    // other half of ADR-0004's promise. Left unaffirmed the Person would meet
    // `VERIFY_EMAIL` again on this very sign-in, so this line is what keeps
    // the one above from being true only the first time.
    expect(signedIn.claims).toMatchObject({
      sub: expect.stringMatching(PERSON_IDENTIFIER),
      email: address,
      email_verified: true,
    });
    expect(await mailCountTo(address)).toBe(2);
  });

  it("writes nothing when that mail is answered after the address has moved", async () => {
    // The one Person the clearing above would be wrong for, and the only way
    // this realm makes one: `citsci-free-an-unaffirmed-address` empties the
    // registration between the mail and the click, leaving them no address and
    // the `UPDATE_EMAIL` that asks for one. Taking that off would leave them
    // with no way to be asked again.
    //
    // `ConfirmAddressByMail` says what refuses the click, and it is not ours.
    // So this case exists to go red on an upgrade that stopped refusing, which
    // `broker/Dockerfile` asks be looked for.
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
 * ADR-0004's guarantee, asserted where a Brokered App actually reads it rather
 * than where the Broker decides it: the address on a token was affirmed by the
 * arriving source or confirmed by the Broker. Every case above holds the
 * negative — an arrival nobody affirmed is stopped before a code exists — and
 * none of them reads what a flow that does finish hands over. `issue #119`
 * decided that no application checks this for itself, which leaves these cases
 * as the whole of what holds the promise it is told to rely on.
 *
 * **The title is the half this covers.** A refresh enters no authentication
 * flow, and the cases below this block hold that half.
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
    // opened about: nobody affirmed what arrived, so the Person holds no
    // address at all until they answer the Broker's own mail.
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

/**
 * The other half of the same guarantee: the path no authentication flow passes
 * through. No required action is evaluated on a refresh, so a session outliving
 * the Person's affirmed address hands their application that address, with
 * `email_verified: false`, for as long as the session lasts (`issue #255`). An
 * administrator's write is what can make one, and the Broker ends the session
 * in the same request.
 */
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
