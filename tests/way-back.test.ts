import { beforeAll, describe, expect, it } from "vitest";
import { Browser, type Page, linksOn, readableTextOf } from "./brokered-app.ts";
import type { Client } from "./clients.ts";
import { type DeclaredClient, registeredClients } from "./realm.ts";
import {
  A_PASSWORD,
  choosePassword,
  freshAddress,
  openConfirmation,
  pageOf,
  register,
} from "./registering.ts";

/**
 * Seam 1: a Person the Broker has finished with is offered the way back to
 * the application that sent them.
 *
 * The dialogue the Broker conducts lives in one browser. A Person who
 * registers in one and opens the confirmation mail in another — which is what
 * a mail client does when it opens a link in whichever browser the machine
 * calls default — finishes at the Broker with nowhere to go: the Person is
 * complete, the application has no account for them at all, and the last page
 * they read says nothing about where to go next (`issue #257`).
 *
 * Every client the realm registers is walked, so an application added to the
 * realm is covered without touching this file.
 *
 * No case here reaches an application, because no Person does: registering
 * happens on the Broker's own pages from beginning to end, and the way back is
 * the only thing on the last of them that leads anywhere.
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

const EVERY_DECLARED_CLIENT: ReadonlyArray<[string, Client]> =
  registeredClients().map((declared) => [declared.name, asClient(declared)]);

/**
 * Registers a Local Credential and comes back with the two pages that end the
 * Person's dialogue, in the browser that was never part of it.
 *
 * `confirmed` is where confirming the address leaves them. `refreshed` is
 * what that same address gives when they reload it, the Broker having
 * forgotten the dialogue entirely.
 */
async function strandedBy(
  client: Client,
): Promise<{ confirmed: Page; refreshed: Page }> {
  const address = freshAddress();
  const { browser, response } = await register(client, address);
  await pageOf(browser, response, client);

  // The mail opened elsewhere: a browser of this Person's that was never part
  // of the dialogue, and holds none of its cookies.
  const elsewhere = new Browser();
  const form = await openConfirmation(elsewhere, client, address);
  const confirmed = await pageOf(
    elsewhere,
    await choosePassword(elsewhere, form, A_PASSWORD),
    client,
  );
  // Read like every other page here, through `follow`: a reload answered with
  // a redirect is then reported as where it led, rather than arriving as a
  // page with nothing on it.
  const reloaded = await elsewhere.get(confirmed.url);
  return { confirmed, refreshed: await pageOf(elsewhere, reloaded, client) };
}

describe.each(EVERY_DECLARED_CLIENT)(
  "a Person who registered at the Broker, sent there through %s",
  (_name, client) => {
    const home = new URL(client.redirectUri).origin;
    let stranded: { confirmed: Page; refreshed: Page };

    beforeAll(async () => {
      stranded = await strandedBy(client);
    });

    /** Every address on the page that would take the Person to the
     *  application. The Broker's own pages are all on another origin, so
     *  which link says what does not matter: one of them leads home. */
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
