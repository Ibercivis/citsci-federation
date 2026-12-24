/**
 * Registering a Local Credential (ADR-0005), walked as a Person walks it:
 * from the sign-in page an application sent them to, through the address they
 * give and the mail that proves they hold it, to the password that finishes
 * it. Every step is driven by submitting what one of the Broker's own pages
 * carries, and no step leaves them: registering never reaches an application.
 *
 * Five suites drive this walk, so it lives here rather than in whichever of
 * them needed it first: `local-credential.test.ts`, about the credential it
 * creates; `way-back.test.ts`, about where it leaves a Person who finished it
 * in another browser; `verified-email-join.test.ts`, which stops at the mail,
 * because a registration nobody answers is what seeds an address nobody
 * affirmed on a Person who then meets a verified arrival at it (`issue #148`);
 * the Conformance Suite's mobile part, `e2e/mobile-split-flow.ts`, which
 * wants none of the steps and only the Person at the end of them
 * (`aPersonWithACredential`); and its closed-state part,
 * `e2e/closed-state.ts`, which wants that Person at the address of an account
 * from before the Broker (`thePersonAt`).
 *
 * Every step takes the client that sent the Person, because the Broker
 * conducts the same dialogue for each one and a case may be about any of them.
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

/** An address nobody has registered yet. Each case registers at one of its
 *  own: the suite shares one Broker, and a Person outlives the case that
 *  created them. */
export const freshAddress = (): string => `${randomUUID()}@local.test`;

/** Long enough for the declared policy, and nothing else about it. */
export const A_PASSWORD = "correct horse battery";

/** The page a landing left the Person on, or a failure saying where they
 *  ended instead. */
export function pageIn(landing: Landing): Page {
  if (landing.at !== "a page") {
    throw new Error(`Sent back to the application at ${landing.location}.`);
  }
  return landing.page;
}

/** Where following that response left this browser, as a page, or a failure
 *  saying where it ended instead. */
export async function pageOf(
  browser: Browser,
  response: Response,
  client: Client,
): Promise<Page> {
  return pageIn(await follow(browser, response, client));
}

/** The form on this page carrying that field. `what` names it in the failure,
 *  which quotes whatever the Broker asked for instead. */
function formAsking(page: Page, field: string, what: string): HtmlForm {
  const form = formsOn(page).find((candidate) => field in candidate.fields);
  if (!form) {
    throw new Error(
      `The Broker asked for no ${what}. Says: ${readableTextOf(page.html)}`,
    );
  }
  return form;
}

/** A registration under way: the browser it happens in, and the PKCE pair the
 *  application that sent the Person there would redeem its code with. */
export interface Registering {
  browser: Browser;
  pkce: Pkce;
  form: HtmlForm;
  /** The page the form is on, for a case that reads what it says. */
  page: Page;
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

/**
 * Asks the Broker to recover the password for an address, from the link its
 * sign-in page offers, and hands back the browser that asked and the page it
 * asked on.
 */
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
 *
 * **The redirect is followed here, and must be.** Sending the form only
 * creates the Person; the mail is sent by the step the redirect carries the
 * flow into. A caller handed the raw response instead waits out
 * `linkMailedTo` on a mail nobody ever asked the Broker to send.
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

/**
 * Follows the link the Broker mailed to the address, in the browser given,
 * and returns the form that then asks for a password. `mailsAlreadyThere` is
 * the mark `mailsTo` read before the mail was asked for, for a case that asks
 * for a second one: the wait is then for a mail that mark does not hold,
 * which a count cannot tell from an eviction (`issue #319`).
 *
 * The browser need not be the one that registered. Where it is not, the
 * Broker first asks the Person to confirm the address is theirs — it cannot
 * know that whoever opened a mailed link is the Person it mailed — and that
 * page carries one link onward, which is followed here.
 */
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

/** The one link on this page that carries on at the Broker. A page that also
 *  offers the way back to the application carries two, and the other one
 *  leaves. */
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

/** Chooses a password on that form, and hands back what the Broker answered. */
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

/**
 * Asks the Broker to recover the password for an address, follows the link
 * that is mailed, and chooses a new password where that link leads.
 */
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
 * Where the walk leaves the browser is nobody's claim here: the credential is
 * set by the form, and the case that asked for this Person signs in again in a
 * browser of its own.
 */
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

/**
 * The Person at an address that is not new, with a Local Credential:
 * registered and confirmed as `aPersonWithACredential` does it.
 *
 * This is the fixture for a case about an address that an application held
 * before the Broker. The tests pass on a used composition (`e2e/composition.ts`),
 * which already has this Person. So the Person signs in first, and is registered
 * only if the Broker refuses. For example, the first run registers
 * `ada@geonity.invalid`, and the second run signs in as that Person.
 */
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
