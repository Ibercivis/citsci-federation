/**
 * Registering a Local Credential (ADR-0005), up to the mail the Broker sends:
 * reaching the form the way a Person reaches it, from the sign-in page an
 * application sent them to, and filling it in.
 *
 * Shared because three suites need it, and not all of them need the same half.
 * `verified-email-join.test.ts` needs a registration nobody ever answers: that
 * is what seeds an address nobody affirmed on a Person who then meets a
 * verified arrival at it (`issue #148`), so it stops before the mail.
 * `local-credential.test.ts` makes claims about every step and drives them
 * one at a time. `e2e/geonity-mobile-sign-in.test.ts` wants none of the steps
 * and only the Person at the end of them, which is what
 * `aPersonWithACredential` is.
 *
 * What is **not** here is redeeming the code the Broker sends the Person back
 * with, or reading the ID token: that is a claim rather than a fixture, and it
 * stays in `local-credential.test.ts`.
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
import { linkMailedTo } from "./mailbox.ts";

/** An address nobody has registered yet. Each caller gets its own, because a
 *  Person outlives the case that created them and the suites share one Broker. */
export const freshAddress = (): string => `${randomUUID()}@local.test`;

/** Long enough for the declared policy, and nothing else about it. */
export const A_PASSWORD = "correct horse battery";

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

/**
 * Presses Yes on the consent page if that is where the Person is, and says
 * where they came to rest. A Person who reaches the application this way was
 * granted a sign-in; one left on any other page was not.
 */
export async function pastConsent(
  client: Client,
  browser: Browser,
  landing: Landing,
): Promise<Landing> {
  if (landing.at !== "a page") return landing;
  const consent = formsOn(landing.page).find(
    (form) => "accept" in form.controls,
  );
  if (!consent) return landing;
  return follow(
    browser,
    await browser.postForm(consent.action, { ...consent.fields, accept: "" }),
    client,
  );
}

/**
 * Follows the link the Broker mailed to the address, in the browser that
 * registered, and returns the form that then asks for a password.
 */
export async function openConfirmation(
  client: Client,
  browser: Browser,
  address: string,
): Promise<HtmlForm> {
  const confirmed = await pageAfter(
    client,
    browser,
    await browser.get(await linkMailedTo(address)),
  );
  const form = formsOn(confirmed).find((each) => "password-new" in each.fields);
  if (!form) throw new Error("Confirming asked for no password.");
  return form;
}

/** Chooses a password on that form, and says where it left the Person. */
export async function choosePassword(
  client: Client,
  browser: Browser,
  form: HtmlForm,
  password: string,
): Promise<Landing> {
  return pastConsent(
    client,
    browser,
    await follow(
      browser,
      await browser.postForm(form.action, {
        ...form.fields,
        "password-new": password,
        "password-confirm": password,
      }),
      client,
    ),
  );
}

/**
 * A Person nobody has met before, with a Local Credential to sign in with:
 * registered at an address of their own, address confirmed, password chosen.
 *
 * This is the fixture for a case whose claim is about what happens *after* a
 * sign-in. Reaching for the realm's `demo` Identity instead makes the case
 * depend on what every earlier run and every other suite left on that Person —
 * which is what `issue #337` was: a Brokered App had already created an
 * account for `demo@example.org`, so the arrival the case was about could not
 * happen a second time.
 *
 * `client` is only the application the Broker thinks sent the Person. The
 * Person it creates belongs to the realm and can sign in through any client.
 */
export async function aPersonWithACredential(
  client: Client,
  password = A_PASSWORD,
): Promise<{ address: string; password: string }> {
  const address = freshAddress();
  const { browser } = await register(client, address);
  await choosePassword(
    client,
    browser,
    await openConfirmation(client, browser, address),
    password,
  );
  return { address, password };
}
