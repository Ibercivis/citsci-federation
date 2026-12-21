import { describe, expect, it } from "vitest";
import { ISSUER } from "./broker.ts";
import {
  Browser,
  createPkce,
  follow,
  type Page,
  requestAuthorization,
  stylesheetsOn,
} from "./brokered-app.ts";
import { PUBLIC_CLIENT } from "./clients.ts";

/** Issue #551: the Broker serves its own fonts and styles, and no page it
 *  shows loads them from a third party. */

async function signInPage(): Promise<Page> {
  const browser = new Browser();
  const { challenge, method } = createPkce();
  const landing = await follow(
    browser,
    await requestAuthorization(browser, PUBLIC_CLIENT, {
      // The realm asks every public client for one.
      nonce: "theme",
      code_challenge: challenge,
      code_challenge_method: method,
    }),
    PUBLIC_CLIENT,
  );
  if (landing.at !== "a page")
    throw new Error(`No sign-in page: ${landing.location}`);
  return landing.page;
}

const urlsIn = (css: string, base: string): string[] =>
  [...css.matchAll(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g)]
    .map((match) => match[2] ?? "")
    .filter((address) => !address.startsWith("data:"))
    .map((address) => new URL(address, base).href);

describe("the sign-in page's look", () => {
  it("comes from the ibercivis theme", async () => {
    expect(stylesheetsOn(await signInPage())).toContainEqual(
      expect.stringMatching(/\/login\/ibercivis\/css\/ibercivis\.css$/),
    );
  });

  it("loads every stylesheet, font and image from the Broker", async () => {
    const broker = new URL(ISSUER).origin;
    const referenced: string[] = [];
    for (const sheet of stylesheetsOn(await signInPage())) {
      const response = await fetch(sheet);
      expect(response.status, sheet).toBe(200);
      referenced.push(sheet, ...urlsIn(await response.text(), sheet));
    }
    expect(
      referenced.filter((address) => !address.startsWith(`${broker}/`)),
    ).toEqual([]);
    for (const address of new Set(referenced)) {
      expect((await fetch(address)).status, address).toBe(200);
    }
  });
});
