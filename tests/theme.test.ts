import { describe, expect, it } from "vitest";
import { ISSUER } from "./broker.ts";
import {
  Browser,
  createPkce,
  follow,
  imagesOn,
  type Page,
  pageTitleOf,
  readableTextOf,
  requestAuthorization,
  stylesheetsOn,
} from "./brokered-app.ts";
import {
  type Client,
  CONFIDENTIAL_CLIENT,
  NAMELESS_CLIENT,
  PUBLIC_CLIENT,
} from "./clients.ts";
import { declaredText } from "./realm.ts";

/** Issue #551: the Broker serves its own fonts and styles, and no page it
 *  shows loads them from a third party. */

async function signInPage(client: Client = PUBLIC_CLIENT): Promise<Page> {
  const browser = new Browser();
  const { challenge, method } = createPkce();
  const landing = await follow(
    browser,
    await requestAuthorization(browser, client, {
      // The realm asks every public client for one.
      nonce: "theme",
      code_challenge: challenge,
      code_challenge_method: method,
    }),
    client,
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

  it("shows no image from another origin", async () => {
    const broker = new URL(ISSUER).origin;
    const images = imagesOn(await signInPage()).map((image) => image.src);

    expect(images).not.toEqual([]);
    expect(
      images.filter(
        (src) => !src.startsWith("data:") && !src.startsWith(`${broker}/`),
      ),
    ).toEqual([]);
  });
});

describe("the sign-in page's header", () => {
  it("names the application, and says which account signs in to it", async () => {
    const page = await signInPage();

    expect(pageTitleOf(page)).toBe(PUBLIC_CLIENT.name);
    expect(readableTextOf(page.html)).toContain(
      declaredText("signInWithIbercivis"),
    );
  });

  it("shows the logo the client declares, from its logoUri", async () => {
    expect(
      imagesOn(await signInPage()).filter((image) =>
        image.className.includes("ib-client-logo"),
      ),
    ).toEqual([
      {
        src: expect.stringMatching(/^data:image\/svg\+xml;base64,/),
        className: "ib-client-logo",
      },
    ]);
  });

  it("shows the name alone for a client that declares no logo", async () => {
    const page = await signInPage(CONFIDENTIAL_CLIENT);

    expect(pageTitleOf(page)).toBe(CONFIDENTIAL_CLIENT.name);
    expect(
      imagesOn(page).filter((image) =>
        image.className.includes("ib-client-logo"),
      ),
    ).toEqual([]);
  });

  it("keeps Keycloak's title for a client with no name and no logo", async () => {
    const page = await signInPage(NAMELESS_CLIENT);

    expect(pageTitleOf(page)).toBe("Sign in to your account");
    expect(readableTextOf(page.html)).not.toContain(
      declaredText("signInWithIbercivis"),
    );
    expect(
      imagesOn(page).filter((image) =>
        image.className.includes("ib-client-logo"),
      ),
    ).toEqual([]);
  });

  it("carries the panel's headline", async () => {
    const text = readableTextOf((await signInPage()).html);

    expect(text).toContain(declaredText("signInPanelTitle"));
    expect(text).toContain(declaredText("signInPanelText"));
  });
});
