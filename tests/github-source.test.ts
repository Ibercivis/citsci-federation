import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { CONFIDENTIAL_CLIENT } from "./clients.ts";
import { PERSON_IDENTIFIER } from "./broker.ts";
import { Browser, attempt, authenticate, follow } from "./brokered-app.ts";
import { linkMailedTo, mailCountTo, mailsTo } from "./mailbox.ts";
import {
  AFFIRMING_SOURCE_A,
  AFFIRMING_SOURCE_B,
  aGitHubNewcomer,
  aNewcomerWhoseAddressIsAffirmed,
  arriving,
  arrivingThroughGitHub,
  primaryAddressOf,
} from "./mock-identity-source.ts";

/**
 * Why: `docs/broker/identity-sources.md`, "GitHub through a provider of ours".
 * The suite shares one Broker, so each case uses an address of its own. A case
 * that waits for a mail mints its newcomer: on a second run, a fixed Identity
 * arrives as the Person that the first run made.
 */

describe("a GitHub Identity whose primary address GitHub verified", () => {
  it("joins the Person who already holds that address", async () => {
    const first = await authenticate(
      CONFIDENTIAL_CLIENT,
      arriving(AFFIRMING_SOURCE_A, "octocat-verified"),
    );
    expect(first.claims.sub).toMatch(PERSON_IDENTIFIER);

    const throughGitHub = await authenticate(
      CONFIDENTIAL_CLIENT,
      arrivingThroughGitHub("github-octocat"),
    );

    expect(throughGitHub.claims.sub).toBe(first.claims.sub);
  });

  it("is a Person straight away at an address nobody holds", async () => {
    const newcomer = aGitHubNewcomer("verified");

    const { claims } = await authenticate(
      CONFIDENTIAL_CLIENT,
      newcomer.arriving(),
    );

    expect(claims.sub).toMatch(PERSON_IDENTIFIER);
    // GitHub sends no `email_verified`: our provider reads its email list.
    expect(claims).toMatchObject({
      email: newcomer.address,
      email_verified: true,
    });
  });
});

describe("a GitHub Identity whose primary address GitHub did not verify", () => {
  it("joins nobody who holds that address, and mails it instead", async () => {
    const holder = await authenticate(
      CONFIDENTIAL_CLIENT,
      arriving(AFFIRMING_SOURCE_A, "spoofed-verified"),
    );
    const address = primaryAddressOf("github-spoofer");
    const mailsAlreadyThere = await mailsTo(address);

    const spoofer = await attempt(
      CONFIDENTIAL_CLIENT,
      arrivingThroughGitHub("github-spoofer"),
    );

    // ADR-0004: whoever answers the mail holds the address.
    expect(spoofer.outcome).toBe("refused-in-the-browser");
    await linkMailedTo(address, mailsAlreadyThere);
    expect(JSON.stringify(spoofer)).not.toContain(holder.claims.sub);
  });

  it("joins whoever answers that mail to the Person holding the address", async () => {
    const holder = aNewcomerWhoseAddressIsAffirmed();
    const person = await authenticate(
      CONFIDENTIAL_CLIENT,
      holder.through(AFFIRMING_SOURCE_A),
    );
    const gitHub = aGitHubNewcomer("unverified", holder.address);
    const mailsAlreadyThere = await mailsTo(holder.address);

    const browser = new Browser();
    const waiting = await attempt(CONFIDENTIAL_CLIENT, {
      browser,
      ...gitHub.arriving(),
    });

    expect(waiting.outcome).toBe("refused-in-the-browser");

    // Answered, in the browser the Broker asked from.
    await follow(
      browser,
      await browser.get(await linkMailedTo(holder.address, mailsAlreadyThere)),
      CONFIDENTIAL_CLIENT,
    );

    const joined = await authenticate(CONFIDENTIAL_CLIENT, gitHub.arriving());

    expect(joined.claims.sub).toBe(person.claims.sub);

    // The link is by Identity, so the check above passes either way. This one
    // asks by address.
    const byAddress = await authenticate(
      CONFIDENTIAL_CLIENT,
      holder.through(AFFIRMING_SOURCE_B),
    );

    expect(byAddress.claims.sub).toBe(person.claims.sub);
  });

  it("is not a Person until an address is confirmed by mail", async () => {
    // Keycloak's own GitHub provider passes this case too. The verified cases
    // above tell the two apart.
    const address = `${randomUUID()}@newcomer.test`;

    const unconfirmed = await attempt(
      CONFIDENTIAL_CLIENT,
      aGitHubNewcomer("unverified").arriving(address),
    );

    expect(unconfirmed.outcome).toBe("refused-in-the-browser");
    await linkMailedTo(address);
    expect(await mailCountTo(address)).toBe(1);
  });
});

/** GitHub verified both Identities, but the Broker cannot read that here. */

describe("a GitHub Identity whose verdict the Broker cannot read", () => {
  it.each([
    ["an email list it cannot read", "unreadableEmails"],
    ["an address the list does not carry", "addressNotListed"],
  ] as const)("is held, with %s", async (_what, shape) => {
    const address = `${randomUUID()}@newcomer.test`;

    const arrival = await attempt(
      CONFIDENTIAL_CLIENT,
      aGitHubNewcomer(shape).arriving(address),
    );

    expect(arrival.outcome).toBe("refused-in-the-browser");
    await linkMailedTo(address);
    expect(await mailCountTo(address)).toBe(1);
  });
});
