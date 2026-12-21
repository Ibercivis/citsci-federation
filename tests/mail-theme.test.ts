import { describe, expect, it } from "vitest";
import base from "../broker/realm/base.json" with { type: "json" };
import { ISSUER } from "./broker.ts";
import { CONFIDENTIAL_CLIENT } from "./clients.ts";
import { linkMailedTo, mailRead, mailsSince, mailsTo } from "./mailbox.ts";
import {
  aPersonWithACredential,
  askForRecovery,
  freshAddress,
  register,
} from "./registering.ts";

/** Issue #551: the Broker's mails have the look of the Cuenta ibercivis
 *  design, and load nothing from a third party. */

const texts = base.localizationTexts.en;

/** Where `send` had the Broker mail, and what that address held before. */
interface Sent {
  address: string;
  before: readonly string[];
}

/** The mail that `send` made the Broker send. */
async function mailSent(send: () => Promise<Sent>) {
  const { address, before } = await send();
  await linkMailedTo(address, before);
  const [sent] = await mailsSince(address, before);
  return mailRead(sent ?? "");
}

const MAILS = [
  {
    mail: "the address verification mail",
    subject: texts.emailVerificationSubject,
    send: async (): Promise<Sent> => {
      const address = freshAddress();
      await register(CONFIDENTIAL_CLIENT, address);
      return { address, before: [] };
    },
  },
  {
    mail: "the password recovery mail",
    subject: texts.passwordResetSubject,
    send: async (): Promise<Sent> => {
      const { address } = await aPersonWithACredential(CONFIDENTIAL_CLIENT);
      const before = await mailsTo(address);
      await askForRecovery(CONFIDENTIAL_CLIENT, address);
      return { address, before };
    },
  },
];

const imagesIn = (html: string): string[] =>
  [...html.matchAll(/<img\b[^>]*\bsrc="([^"]+)"/g)].map((m) => m[1] ?? "");

const linksIn = (html: string): string[] =>
  [...html.matchAll(/<a\b[^>]*\bhref="([^"]+)"/g)].map((m) =>
    (m[1] ?? "").replaceAll("&amp;", "&"),
  );

describe.each(MAILS)("$mail", ({ subject, send }) => {
  it("has the subject the realm gives it", async () => {
    expect((await mailSent(send)).Subject).toBe(subject);
  });

  it("shows the ibercivis logo, served by the Broker", async () => {
    const images = imagesIn((await mailSent(send)).HTML);

    expect(images).toHaveLength(1);
    const [logo = ""] = images;
    expect(logo.startsWith(`${new URL(ISSUER).origin}/`)).toBe(true);
    const response = await fetch(logo);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/png");
  });

  it("gives the same link in the button and in the line below it", async () => {
    const toTheBroker = linksIn((await mailSent(send)).HTML).filter((href) =>
      href.startsWith(ISSUER),
    );

    expect(toTheBroker).toHaveLength(2);
    expect(new Set(toTheBroker).size).toBe(1);
  });
});
