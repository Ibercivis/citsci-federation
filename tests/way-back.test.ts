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

/** `docs/broker/clients.md`, "A base address on every client, so a Person can
 *  get back". */

/** A trailing `*` is a pattern: Keycloak accepts any address that matches it. */
const asClient = (declared: DeclaredClient): Client => ({
  id: declared.clientId,
  name: declared.name,
  redirectUri: (declared.redirectUris[0] ?? "").replace(/\*$/, "way-back"),
});

/** The third value is the client's `baseUrl`, not the origin of a redirect URI:
 *  Geonity's mobile callback, `es.ibercivis.geonity:/oauth2redirect`, has
 *  none. */
const EVERY_CLIENT_AND_ITS_HOME: ReadonlyArray<[string, Client, string]> =
  registeredClients().map((declared) => [
    declared.name || declared.clientId,
    asClient(declared),
    declared.baseUrl,
  ]);

/** Finishes a registration in a second browser. `confirmed` is the page after
 *  the password and the terms. `refreshed` is the same address loaded again,
 *  when the Broker has forgotten the dialogue. */
async function strandedBy(
  client: Client,
): Promise<{ confirmed: Page; refreshed: Page }> {
  const address = freshAddress();
  const { landing } = await register(client, address);
  // Throws if registering did not leave the Person on a page of the Broker.
  pageIn(landing);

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
