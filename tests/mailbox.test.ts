import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { ISSUER, configured } from "./broker.ts";
import { linkMailedTo, mailCountTo, mailsSince, mailsTo } from "./mailbox.ts";

/**
 * `mailbox.ts` against the catcher itself, which is the one collaborator it
 * has. Every other suite reads it to decide whether the Broker mailed an
 * address, and ADR-0004's negative property is read through it — an arrival
 * nobody affirmed is **mailed** rather than joined. So a reading of "no mail
 * reached this address" that the catcher can produce on its own is a false
 * alarm about that property, and these cases are what stand in its way
 * (`issue #319`).
 *
 * `mailbox.ts` carries why a count cannot answer this. What these cases add is
 * the condition itself, **staged rather than waited for**: a stack reaches the
 * catcher's bound only after hours, and which address a drop lands on is
 * chance — it was seen twice in four runs. CI starts a catcher per run and
 * never reaches the bound at all, so nothing but a staged drop holds the fix
 * up.
 */

const MAILBOX = configured("MAIL_BASE_URL");

/** Puts a mail in the catcher as the Broker would, carrying a link the Broker
 *  would carry — `linkMailedTo` returns that link and nothing else. */
async function deliver(address: string, subject: string): Promise<void> {
  const response = await fetch(`${MAILBOX}/api/v1/send`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      From: { Email: "broker@stand-in.test" },
      To: [{ Email: address }],
      Subject: subject,
      Text: `Follow ${ISSUER}/stand-in/${subject} to confirm.`,
    }),
  });
  if (!response.ok) {
    throw new Error(
      `The catcher refused a stand-in mail: HTTP ${response.status}.`,
    );
  }
}

/**
 * Drops the oldest of `mailsAlreadyThere`, which is what the catcher does to
 * its own oldest once it is full. Named for the effect rather than the call:
 * nothing here deletes a mail on purpose, it reproduces what the catcher does
 * unasked.
 *
 * **It confirms the drop**, because a case staging one is otherwise green
 * against a catcher that ignored it: both cases below pass with no drop at
 * all, and the fix they are here for would be unheld.
 */
async function dropTheOldestAsTheCatcherWould(
  address: string,
  mailsAlreadyThere: readonly string[],
): Promise<void> {
  const oldest = mailsAlreadyThere.at(-1);
  if (oldest === undefined) {
    throw new Error("Nothing to drop: the mark is empty.");
  }
  const response = await fetch(`${MAILBOX}/api/v1/messages`, {
    method: "DELETE",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ IDs: [oldest] }),
  });
  if (!response.ok) {
    throw new Error(`The catcher refused a drop: HTTP ${response.status}.`);
  }
  if ((await mailsTo(address)).includes(oldest)) {
    throw new Error(`The catcher kept ${oldest} after accepting the drop.`);
  }
}

/** An address no run before this one has sent to, so what it holds is only
 *  what the case put there. */
const anUnusedAddress = () => `${randomUUID()}@mailbox-case.test`;

describe("a mail is read by which mail it is, never by how many there are", () => {
  it("finds the arrival when an older mail to the same address is dropped", async () => {
    const address = anUnusedAddress();
    await deliver(address, "first");
    await deliver(address, "second");

    // What the address held before the Broker was asked for anything: the
    // mark every reading below is taken against.
    const mailsAlreadyThere = await mailsTo(address);
    expect(mailsAlreadyThere).toHaveLength(2);

    await deliver(address, "third");
    // The catcher, full, drops its oldest — and the oldest here is this
    // address's own. Counted, the address holds two mails before and two
    // after, so an arrival and a departure cancel out.
    await dropTheOldestAsTheCatcherWould(address, mailsAlreadyThere);

    expect(await linkMailedTo(address, mailsAlreadyThere)).toBe(
      `${ISSUER}/stand-in/third`,
    );
  });

  it("reports one arrival when an older mail is dropped beside it", async () => {
    // The other half: a case that has read the link then asks how many mails
    // its arrival cost, because ADR-0004 holds the Broker to one per bad
    // arrival. Subtracting a mark from a count answers that wrongly for the
    // same reason.
    const address = anUnusedAddress();
    await deliver(address, "first");
    await deliver(address, "second");
    const mailsAlreadyThere = await mailsTo(address);

    await deliver(address, "third");
    await dropTheOldestAsTheCatcherWould(address, mailsAlreadyThere);

    expect(await mailsSince(address, mailsAlreadyThere)).toHaveLength(1);
    // And the reading this replaces, asserted so that the case says why the
    // mark is worth its lines: the address holds as many mails as it did
    // before, so `mailCountTo` is two whether the third arrived or not.
    expect(await mailCountTo(address)).toBe(mailsAlreadyThere.length);
  });
});
