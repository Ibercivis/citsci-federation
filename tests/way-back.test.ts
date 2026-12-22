import { beforeAll, describe, expect, it } from "vitest";
import {
  ACCEPTS_THE_TERMS,
  Browser,
  type Page,
  linksOn,
  readableTextOf,
  termsFormOn,
} from "./brokered-app.ts";
import type { Client } from "./clients.ts";
import { type DeclaredClient, registeredClients } from "./realm.ts";
import {
  A_PASSWORD,
  choosePassword,
  freshAddress,
  openConfirmation,
  pageIn,
  pageOf,
  register,
} from "./registering.ts";

/**
 * Seam 1: a Person the Broker has finished with is offered the way back to
 * the application that sent them.
 *
 * The dialogue the Broker conducts lives in one browser, and a mail client
 * opens a link in whichever browser the machine calls default. So a Person
 * registers in one, confirms the address in another, and is left at the Broker
 * with nowhere to go (`issue #257`).
 *
 * Every client the realm registers is walked, so an application added to the
 * realm is covered without touching this file. What each page reads that link
 * from is `broker/README.md`'s.
 */

/** Each registered client, as an application driving the walk: one address to
 *  ask to come back to is enough, and no case arrives there.
 *
 *  A trailing `*` is a pattern rather than an address. Keycloak matches it
 *  against whatever is asked for, so anything it accepts will do. */
const asClient = (declared: DeclaredClient): Client => ({
  id: declared.clientId,
  name: declared.name,
  redirectUri: (declared.redirectUris[0] ?? "").replace(/\*$/, "way-back"),
});

/**
 * Every client the realm registers, with the address its way back has to
 * lead to.
 *
 * That address is the client's own `baseUrl`, which is the field these cases
 * are about: it is what Keycloak's pages read, so it is what a link on one of
 * them is measured against. Taken from a redirect URI instead, a client whose
 * callback and whose base address differ would be asked for a way back to
 * neither — and Geonity's mobile callback, `es.ibercivis.geonity:/…`
 * (ADR-0022), has no origin for a URL to parse out of it at all.
 */
const EVERY_CLIENT_AND_ITS_HOME: ReadonlyArray<[string, Client, string]> =
  registeredClients().map((declared) => [
    declared.name || declared.clientId,
    asClient(declared),
    declared.baseUrl,
  ]);

/**
 * Registers a Local Credential and comes back with the two pages that end the
 * Person's dialogue, in the browser that was never part of it.
 *
 * `confirmed` is where confirming the address leaves them, past the sign-in
 * service's terms, which a new Person accepts in that browser too: the
 * dialogue is not finished until they do. `refreshed` is what that same
 * address gives when they reload it, the Broker having forgotten the dialogue
 * entirely.
 */
async function strandedBy(
  client: Client,
): Promise<{ confirmed: Page; refreshed: Page }> {
  const address = freshAddress();
  const { landing } = await register(client, address);
  // Registering leaves the Person on the Broker's own page asking them to
  // open the mail, never back at the application.
  pageIn(landing);

  // The mail opened elsewhere: a browser of this Person's that was never part
  // of the dialogue, and holds none of its cookies.
  const elsewhere = new Browser();
  const form = await openConfirmation(elsewhere, client, address);
  let confirmed = await pageOf(
    elsewhere,
    await choosePassword(elsewhere, form, A_PASSWORD),
    client,
  );
  const terms = termsFormOn(confirmed);
  if (terms) {
    confirmed = await pageOf(
      elsewhere,
      await elsewhere.postForm(terms.action, {
        ...terms.fields,
        [ACCEPTS_THE_TERMS]: "",
      }),
      client,
    );
  }
  // Read like every other page here, through `follow`: a reload answered with
  // a redirect is then reported as where it led, rather than arriving as a
  // page with nothing on it.
  const reloaded = await elsewhere.get(confirmed.url);
  return { confirmed, refreshed: await pageOf(elsewhere, reloaded, client) };
}

describe.each(EVERY_CLIENT_AND_ITS_HOME)(
  "a Person who registered at the Broker, sent there through %s",
  (_name, client, home) => {
    let stranded: { confirmed: Page; refreshed: Page };

    beforeAll(async () => {
      stranded = await strandedBy(client);
    });

    /** Every address on the page that would take the Person to the
     *  application. The Broker's own pages are served from somewhere else
     *  entirely, so which link says what does not matter: one of them leads
     *  home. */
    const waysBack = (page: Page) =>
      linksOn(page)
        .map((link) => link.href)
        .filter((href) => href.startsWith(home));

    it("is offered the way back by the page confirming the address", () => {
      expect(
        waysBack(stranded.confirmed),
        `The Person holds an account at the Broker, the application at ${home} holds none for them, and nothing on this page leads there. Says: ${readableTextOf(stranded.confirmed.html)}`,
      ).not.toEqual([]);
    });

    it("is offered the way back by the error reloading it gives", () => {
      expect(
        waysBack(stranded.refreshed),
        `This page tells the Person to click the way back to ${home} and renders none. Says: ${readableTextOf(stranded.refreshed.html)}`,
      ).not.toEqual([]);
    });
  },
);
