import { beforeAll, describe, expect, it } from "vitest";
import { Browser, formsOn } from "../brokered-app.ts";
import { configured } from "../broker.ts";
import { DEMO_IDENTITY } from "../clients.ts";
import { requireAnswering } from "./composition.ts";
import { land, press } from "./server-rendered.ts";

/**
 * The Observatorio signing a Person in, driven as a browser drives it.
 *
 * Its own file rather than an entry in `apps.ts`, as LostAtNight's sign-in has
 * one: the claims `apps.ts` walks are walked across two applications on
 * purpose, and this is the one place the Observatorio's half of the
 * integration is driven at all — `python-social-auth`, which no other
 * application here signs in with (`issue #326`). No JavaScript is needed on
 * any page it crosses, so the fetch-based harness drives it.
 *
 * What it does not assert is a Person Identifier on a page: the Observatorio
 * keeps it and shows it nowhere, and seam 3 reads one only where an
 * application already exposes it. Nor closed registration, which that
 * application has not closed.
 */

const APP = configured("OBSERVATORIO_BASE_URL");

/** Where `social_django.urls` starts the sign-in for the backend this site
 *  names `ibercivis`. Written out rather than discovered, and read by path
 *  rather than by its label, which is in whatever language the site serves. */
const SIGN_IN_PATH = "/oauth2/login/ibercivis/";

beforeAll(() => requireAnswering([APP]));

describe("the Observatorio, signed in with an Ibercivis account", () => {
  it("sends a Person to the Broker and brings them back signed in", async () => {
    const browser = new Browser();

    const login = await land(browser, await browser.get(`${APP}/login/`));
    expect(
      login.html,
      "the sign-in page offers an Ibercivis account, which it does only when " +
        "the composition gave it all three settings",
    ).toContain(SIGN_IN_PATH);

    const broker = await land(
      browser,
      await browser.get(new URL(SIGN_IN_PATH, login.url).href),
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

    // Consent is the realm's decision, not this application's: the client is
    // declared `consentRequired`, and a Person who has already consented is
    // not asked again. Either way the sign-in finishes.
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
    expect(
      new URL(page.url).pathname,
      "signed in, not sent back to the sign-in page",
    ).not.toContain("/login/");
    // The account the site made on the first arrival is named after its
    // address, there being no name claim to take one from, and the same
    // account is reached on every arrival after it.
    expect(page.html, "the page names the account").toContain(
      DEMO_IDENTITY.email,
    );
    expect(page.html, "and offers to sign out of it").toContain(
      'action="/logout/"',
    );
  });
});
