import { beforeAll, describe, expect, it } from "vitest";
import {
  ACCEPTS_THE_TERMS,
  Browser,
  formsOn,
  type Page,
  termsFormOn,
} from "../brokered-app.ts";
import { PERSON_IDENTIFIER, configured } from "../broker.ts";
import { DEMO_IDENTITY } from "../clients.ts";
import { requireAnswering } from "./composition.ts";

/**
 * LostAtNight signing a Person in, driven as a browser drives it. The tests
 * outside `tests/e2e/` act as the Brokered App. This file acts as the Person,
 * so it tests what the application itself sends and shows. The crossing to
 * another client is in `conformance.test.ts`.
 */

const APP = configured("LOSTATNIGHT_BASE_URL");

/** The realm registers the callback under this path. */
const SIGN_IN_PATH = "/accounts/oidc/ibercivis/login/";

/** `follow` in `brokered-app.ts` stops at the application's callback. Here the
 *  application answers its own callback, so this goes on until a page. */
async function land(browser: Browser, response: Response): Promise<Page> {
  let current = response;
  for (let hop = 0; hop < 12; hop += 1) {
    const location = current.headers.get("location");
    if (!location) return { url: current.url, html: await current.text() };
    current = await browser.get(new URL(location, current.url).href);
  }
  throw new Error(
    "More than twelve redirects without a page. A loop is not a refusal, so " +
      "this says so rather than reporting one.",
  );
}

async function press(
  browser: Browser,
  page: Page,
  form: { action: string; fields: Record<string, string> },
  pressed: Record<string, string> = {},
): Promise<Page> {
  const action = new URL(form.action, page.url).href;
  return land(
    browser,
    await browser.postForm(action, { ...form.fields, ...pressed }),
  );
}

beforeAll(() => requireAnswering([APP]));

describe("LostAtNight, signed in with an Ibercivis account", () => {
  it("sends a Person to the Broker and brings them back signed in", async () => {
    const browser = new Browser();

    const login = await land(
      browser,
      await browser.get(`${APP}/accounts/login/`),
    );
    expect(
      login.html,
      "the sign-in page offers an Ibercivis account",
    ).toContain(SIGN_IN_PATH);
    // ADR-0027. The sign-up address still answers, to explain itself, so this
    // reads the page and not the status of that address.
    expect(
      login.html,
      "and no longer offers to create an account here",
    ).not.toContain("/accounts/signup/");

    const broker = await land(
      browser,
      await browser.get(`${APP}${SIGN_IN_PATH}?process=login`),
    );
    expect(
      new URL(broker.url).host,
      "the Broker's own page, nobody else's",
    ).toBe(new URL(configured("BROKER_ISSUER")).host);

    const form = formsOn(broker).find(
      (candidate) => "password" in candidate.fields,
    );
    expect(form, "a sign-in form on the Broker's page").toBeDefined();
    let page = await press(browser, broker, form!, {
      username: DEMO_IDENTITY.username,
      password: DEMO_IDENTITY.password,
    });

    // Asked once per version, so earlier runs decide whether they appear.
    const terms = termsFormOn(page);
    if (terms) {
      page = await press(browser, page, terms, { [ACCEPTS_THE_TERMS]: "" });
    }

    // Asked once per Person and application (ADR-0020).
    const consent = formsOn(page).find(
      (candidate) => "accept" in candidate.controls,
    );
    if (consent) {
      page = await press(browser, page, consent, {
        accept: consent.controls.accept!,
      });
    }

    expect(new URL(page.url).host, "back on the application").toBe(
      new URL(APP).host,
    );
    // The Broker confirmed the address (ADR-0004). An application that asks
    // again serves /accounts/confirm-email/ instead of signing the Person in.
    expect(page.url, "not asked to confirm the address again").not.toContain(
      "confirm-email",
    );
    expect(page.html).toContain(DEMO_IDENTITY.username);

    const profile = await land(
      browser,
      await browser.get(`${APP}/user-profile/`),
    );
    expect(profile.url, "the personal area, not the sign-in page").toContain(
      "/user-profile/",
    );
    const shown = /ibercivis-account-id">([^<]+)</
      .exec(profile.html)?.[1]
      ?.trim();
    expect(shown, "the identifier the Broker minted, on the page").toMatch(
      PERSON_IDENTIFIER,
    );
  });
});
