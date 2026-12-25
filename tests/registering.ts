/**
 * Registers a Local Credential (ADR-0005) as a Person does it, on the Broker's
 * own pages and through its mail.
 */

import { randomUUID } from "node:crypto";
import { ISSUER } from "./broker.ts";
import type { Client } from "./clients.ts";
import {
  Browser,
  type HtmlForm,
  type Landing,
  type Page,
  type Pkce,
  attempt,
  createPkce,
  follow,
  formsOn,
  linksOn,
  readableTextOf,
  requestAuthorization,
} from "./brokered-app.ts";
import { linkMailedTo, mailsTo } from "./mailbox.ts";

/** One for each case: the Persons of earlier cases and runs are still in the
 *  Broker. */
export const freshAddress = (): string => `${randomUUID()}@local.test`;

/** Long enough: `docs/broker/registration.md`, "The policy is". */
export const A_PASSWORD = "correct horse battery";

export function pageIn(landing: Landing): Page {
  if (landing.at !== "a page") {
    throw new Error(`Sent back to the application at ${landing.location}.`);
  }
  return landing.page;
}

export async function pageOf(
  browser: Browser,
  response: Response,
  client: Client,
): Promise<Page> {
  return pageIn(await follow(browser, response, client));
}

function formAsking(page: Page, field: string, what: string): HtmlForm {
  const form = formsOn(page).find((candidate) => field in candidate.fields);
  if (!form) {
    throw new Error(
      `The Broker asked for no ${what}. Says: ${readableTextOf(page.html)}`,
    );
  }
  return form;
}

export interface Registering {
  browser: Browser;
  pkce: Pkce;
  form: HtmlForm;
  page: Page;
}

export async function offeredOnSignIn(
  client: Client,
  link: RegExp,
  field: string,
  what: string,
): Promise<Registering> {
  const browser = new Browser();
  const pkce = createPkce("S256");
  const signIn = await pageOf(
    browser,
    await requestAuthorization(browser, client, {
      nonce: randomUUID(),
      code_challenge: pkce.challenge,
      code_challenge_method: pkce.method,
    }),
    client,
  );
  const offer = linksOn(signIn).find((each) => link.test(each.text));
  if (!offer) throw new Error(`The sign-in page offers no ${what}.`);

  const page = await pageOf(browser, await browser.get(offer.href), client);
  return {
    browser,
    pkce,
    form: formAsking(page, field, `form to ${what}`),
    page,
  };
}

export async function askForRecovery(
  client: Client,
  address: string,
): Promise<{ browser: Browser; page: Page }> {
  const {
    browser,
    form: ask,
    page,
  } = await offeredOnSignIn(client, /forgot/i, "username", "recovery");
  await browser.postForm(ask.action, { ...ask.fields, username: address });
  return { browser, page };
}

export const registrationForm = (client: Client) =>
  offeredOnSignIn(client, /register/i, "email", "registration");

/**
 * The form asks for no password: `docs/broker/registration.md`, "The password
 * is chosen after the address is confirmed".
 *
 * The redirect must be followed. Sending the form only creates the Person, and
 * the Broker sends the mail when the browser opens the next page.
 */
export async function register(
  client: Client,
  address: string,
): Promise<Registering & { landing: Landing }> {
  const registering = await registrationForm(client);
  const { browser, form } = registering;
  const landing = await follow(
    browser,
    await browser.postForm(form.action, {
      ...form.fields,
      email: address,
    }),
    client,
  );
  return { ...registering, landing };
}

/** In a browser other than the one that registered, the Broker first shows a
 *  page that asks the Person to confirm the address, with one link onward. */
export async function openConfirmation(
  browser: Browser,
  client: Client,
  address: string,
  mailsAlreadyThere: readonly string[] = [],
): Promise<HtmlForm> {
  let page = await pageOf(
    browser,
    await browser.get(await linkMailedTo(address, mailsAlreadyThere)),
    client,
  );
  if (!formsOn(page).some((each) => "password-new" in each.fields)) {
    page = await pageOf(browser, await browser.get(onwardIn(page)), client);
  }
  return formAsking(page, "password-new", "password to choose");
}

/** Keycloak's page has one link: onward, or back to the application. Only the
 *  first is at the issuer. */
function onwardIn(page: Page): string {
  const onward = linksOn(page)
    .map((link) => link.href)
    .filter((href) => href.startsWith(ISSUER));
  if (onward.length !== 1) {
    throw new Error(
      `The Broker offered ${onward.length} ways to carry on where a Person ` +
        `follows one. Says: ${readableTextOf(page.html)}`,
    );
  }
  return onward[0] ?? "";
}

export async function choosePassword(
  browser: Browser,
  form: HtmlForm,
  password: string,
): Promise<Response> {
  return browser.postForm(form.action, {
    ...form.fields,
    "password-new": password,
    "password-confirm": password,
  });
}

export async function recoverPassword(
  client: Client,
  address: string,
  password: string,
): Promise<{ mailsBeforeChoosing: string[] }> {
  const mailsAlreadyThere = await mailsTo(address);
  const { browser } = await askForRecovery(client, address);
  const form = await openConfirmation(
    browser,
    client,
    address,
    mailsAlreadyThere,
  );
  const mailsBeforeChoosing = await mailsTo(address);
  await choosePassword(browser, form, password);
  return { mailsBeforeChoosing };
}

/** For a case about what happens after a sign-in. The realm's `demo` Identity can
 *  already have an account at an application, from an earlier run. */
export async function aPersonWithACredential(
  client: Client,
  password = A_PASSWORD,
  address = freshAddress(),
): Promise<{ address: string; password: string }> {
  const mailsAlreadyThere = await mailsTo(address);
  const { browser } = await register(client, address);
  const form = await openConfirmation(
    browser,
    client,
    address,
    mailsAlreadyThere,
  );
  await follow(browser, await choosePassword(browser, form, password), client);
  return { address, password };
}

/** Signs in first, because a used composition (`e2e/composition.ts`) already has
 *  this Person. */
export async function thePersonAt(
  client: Client,
  address: string,
  password = A_PASSWORD,
): Promise<{ address: string; password: string }> {
  const signIn = await attempt(client, {
    pkce: createPkce("S256"),
    as: { username: address, password },
  });
  if (signIn.outcome === "authenticated") return { address, password };
  try {
    return await aPersonWithACredential(client, password, address);
  } catch (cause) {
    throw new Error(
      `The Broker refused ${address} with the suite's password, and did not ` +
        "register that address again. Either a person registered it with " +
        "another password, or an earlier run stopped before it answered the " +
        "Broker's confirmation mail. `pnpm apps:reset` clears both. " +
        `The sign-in ended: ${signIn.outcome}.`,
      { cause },
    );
  }
}
