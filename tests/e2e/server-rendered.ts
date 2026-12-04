/**
 * Walking a server-rendered Brokered App with the fetch-based harness: no
 * JavaScript runs, so a page is whatever the server answered once every
 * redirect has been followed.
 *
 * `follow` in `brokered-app.ts` stops at the application's callback, because
 * there it is the application. Here the application answers for itself, so
 * these follow redirects across both hosts until a page is served.
 */

import type { Browser, HtmlForm, Page } from "../brokered-app.ts";

/** Follows redirects by hand, across both hosts, until a page is served. */
export async function land(
  browser: Browser,
  response: Response,
): Promise<Page> {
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

/** Submits a form the way a browser does: its own fields, plus the one
 *  control pressed. */
export async function press(
  browser: Browser,
  page: Page,
  form: Pick<HtmlForm, "action" | "fields">,
  pressed: Record<string, string> = {},
): Promise<Page> {
  const action = new URL(form.action, page.url).href;
  return land(
    browser,
    await browser.postForm(action, { ...form.fields, ...pressed }),
  );
}
