import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { ISSUER, configured } from "./broker.ts";
import { linkMailedTo, mailCountTo, mailsSince, mailsTo } from "./mailbox.ts";

/** These cases stage what the catcher does when it is full: it drops its oldest
 *  mail (issue #319). CI never fills it. */

const MAILBOX = configured("MAIL_BASE_URL");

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
    throw new Error(
      `The catcher kept ${oldest} after accepting the drop, so this case stages nothing.`,
    );
  }
}

const anUnusedAddress = () => `${randomUUID()}@mailbox-case.test`;

describe("a mail is read by which mail it is, never by how many there are", () => {
  it("finds the arrival when an older mail to the same address is dropped", async () => {
    const address = anUnusedAddress();
    await deliver(address, "first");
    await deliver(address, "second");

    const mailsAlreadyThere = await mailsTo(address);
    expect(mailsAlreadyThere).toHaveLength(2);

    await deliver(address, "third");
    await dropTheOldestAsTheCatcherWould(address, mailsAlreadyThere);

    expect(await linkMailedTo(address, mailsAlreadyThere)).toBe(
      `${ISSUER}/stand-in/third`,
    );
  });

  it("reports one arrival when an older mail is dropped beside it", async () => {
    const address = anUnusedAddress();
    await deliver(address, "first");
    await deliver(address, "second");
    const mailsAlreadyThere = await mailsTo(address);

    await deliver(address, "third");
    await dropTheOldestAsTheCatcherWould(address, mailsAlreadyThere);

    expect(await mailsSince(address, mailsAlreadyThere)).toHaveLength(1);
    expect(
      await mailCountTo(address),
      "a count is the same whether the third mail arrived or not",
    ).toBe(mailsAlreadyThere.length);
  });
});
