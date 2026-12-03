/**
 * Registering a Local Credential (ADR-0005), up to the mail the Broker sends:
 * reaching the form the way a Person reaches it, from the sign-in page an
 * application sent them to, and filling it in.
 *
 * Shared because two suites need the half **before** the mail.
 * `local-credential.test.ts` drives it to the end, and
 * `verified-email-join.test.ts` needs a registration nobody ever answers: that
 * is what seeds an address nobody affirmed on a Person who then meets a
 * verified arrival at it (`issue #148`). Everything past the mail stays in
 * `local-credential.test.ts`, which is the only place that cares.
 *
 * Every step takes the client that sent the Person, because the Broker
 * conducts the same dialogue for each one and a case may be about any of them.
 */

import { randomUUID } from "node:crypto";
import type { Client } from "./clients.ts";
import {
  Browser,
  type HtmlForm,
  type Landing,
  type Page,
  type Pkce,
  createPkce,
  follow,
  formsOn,
  linksOn,
  requestAuthorization,
} from "./brokered-app.ts";

/** The page a Person is on, or a failure saying where they ended instead. */
export async function pageAfter(
  client: Client,
  browser: Browser,
  response: Response,
): Promise<Page> {
  const landing = await follow(browser, response, client);
  if (landing.at !== "a page") {
    throw new Error(`Sent back to the application at ${landing.location}.`);
  }
  return landing.page;
}

/** A registration under way: the browser it happens in, and the PKCE pair the
 *  application that sent the Person there would redeem its code with. */
export interface Registering {
  browser: Browser;
  pkce: Pkce;
  form: HtmlForm;
}

/**
 * A page the Broker's sign-in page links to, reached the way a Person reaches
 * it: from the sign-in page an application sent them to, by the link whose
 * text matches. Returns the form on it that carries `field`; `what` names the
 * page in the failure.
 */
export async function offeredOnSignIn(
  client: Client,
  link: RegExp,
  field: string,
  what: string,
): Promise<Registering> {
  const browser = new Browser();
  const pkce = createPkce("S256");
  const signIn = await pageAfter(
    client,
    browser,
    await requestAuthorization(browser, client, {
      nonce: randomUUID(),
      code_challenge: pkce.challenge,
      code_challenge_method: pkce.method,
    }),
  );
  const offer = linksOn(signIn).find((each) => link.test(each.text));
  if (!offer) throw new Error(`The sign-in page offers no ${what}.`);

  const page = await pageAfter(client, browser, await browser.get(offer.href));
  const form = formsOn(page).find((candidate) => field in candidate.fields);
  if (!form) throw new Error(`The ${what} page carries no form.`);
  return { browser, pkce, form };
}

/** The Broker's registration form. */
export const registrationForm = (client: Client) =>
  offeredOnSignIn(client, /register/i, "email", "registration");

/**
 * Fills the registration form in and sends it, and says where that left the
 * Person.
 *
 * The form asks for the address alone. The password is set only once the
 * address is confirmed, so until then there is no credential to sign in with
 * at all — which is Keycloak's own behaviour once the realm confirms
 * addresses, and the stricter of the two it offers.
 */
export async function register(
  client: Client,
  address: string,
): Promise<Registering & { landing: Landing }> {
  const registering = await registrationForm(client);
  const { browser, form } = registering;
  const response = await browser.postForm(form.action, {
    ...form.fields,
    email: address,
  });
  const landing = await follow(browser, response, client);
  return { ...registering, landing };
}
