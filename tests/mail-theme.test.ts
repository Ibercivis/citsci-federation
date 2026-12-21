import { beforeAll, describe, expect, it } from "vitest";
import { ISSUER } from "./broker.ts";
import { linksOn } from "./brokered-app.ts";
import { CONFIDENTIAL_CLIENT } from "./clients.ts";
import { type Mail, mailArrivedAt, mailsTo } from "./mailbox.ts";
import {
  aPersonWithACredential,
  askForRecovery,
  freshAddress,
  recoverPassword,
  register,
} from "./registering.ts";
import { declaredText } from "./realm.ts";

/** Issue #551: the Broker's mails have the look of the Cuenta ibercivis
 *  design, and load nothing from a third party. */

/** `links` counts the different links to the Broker in a mail. */
const MAILS = [
  {
    mail: "the address verification mail",
    subject: declaredText("emailVerificationSubject"),
    preheader: declaredText("preheader.email-verification"),
    links: 1,
    send: async (): Promise<Mail> => {
      const address = freshAddress();
      await register(CONFIDENTIAL_CLIENT, address);
      return mailArrivedAt(address);
    },
  },
  {
    mail: "the password recovery mail",
    subject: declaredText("passwordResetSubject"),
    preheader: declaredText("preheader.password-reset"),
    links: 1,
    send: async (): Promise<Mail> => {
      const { address } = await aPersonWithACredential(CONFIDENTIAL_CLIENT);
      const alreadySent = await mailsTo(address);
      await askForRecovery(CONFIDENTIAL_CLIENT, address);
      return mailArrivedAt(address, alreadySent);
    },
  },
  {
    mail: "the mail sent when a password is set",
    subject: declaredText("eventUpdateCredentialSubject"),
    preheader: declaredText("preheader.event-update_credential"),
    links: 0,
    send: async (): Promise<Mail> => {
      const { address } = await aPersonWithACredential(CONFIDENTIAL_CLIENT);
      const { mailsBeforeChoosing } = await recoverPassword(
        CONFIDENTIAL_CLIENT,
        address,
        "a new password, for the mail",
      );
      return mailArrivedAt(address, mailsBeforeChoosing);
    },
  },
];

const imagesIn = (html: string): string[] =>
  [...html.matchAll(/<img\b[^>]*\bsrc="([^"]+)"/g)].map((m) => m[1] ?? "");

describe.each(MAILS)("$mail", ({ subject, preheader, links, send }) => {
  let mail: Mail;
  beforeAll(async () => {
    mail = await send();
  });

  it("has the subject the realm gives it", () => {
    expect(mail.Subject).toBe(subject);
  });

  it("opens with its preheader, the line a mail program shows after the subject", () => {
    const body = mail.HTML.slice(mail.HTML.indexOf("<body"));
    expect(body.indexOf(preheader)).toBeGreaterThan(0);
    expect(body.indexOf(preheader)).toBeLessThan(body.indexOf("<table"));
  });

  it("shows the ibercivis logo, served by the Broker", async () => {
    const images = imagesIn(mail.HTML);

    expect(images).toHaveLength(1);
    const [logo = ""] = images;
    expect(logo.startsWith(`${new URL(ISSUER).origin}/`)).toBe(true);
    const response = await fetch(logo);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/png");
  });

  it("links to the Broker only from its button and the line below it, if it has a button", () => {
    const toTheBroker = linksOn({ url: ISSUER, html: mail.HTML })
      .map((link) => link.href)
      .filter((href) => href.startsWith(ISSUER));

    expect(toTheBroker).toHaveLength(2 * links);
    expect(new Set(toTheBroker).size).toBe(links);
  });
});
