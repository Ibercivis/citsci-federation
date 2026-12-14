/**
 * What the Conformance Suite does with any Candidate's descriptor
 * (`descriptor.ts`). It names no Candidate: the released runner imports it for
 * an application outside the composition, whose run has none of the
 * composition's addresses to read.
 */

import type { Frame, Page } from "playwright";
import { BROKER_HOST, navigating } from "./composition.ts";
import type { BrokeredApp } from "./descriptor.ts";

/**
 * Opens one of an application's pages, its sign-in page unless told
 * otherwise, and presses its offer of an Ibercivis account. Returns once the
 * browser has left that page.
 */
export async function sendToTheBroker(
  page: Page,
  app: BrokeredApp,
  path: string = app.signInPath,
): Promise<void> {
  await page.goto(`${app.base}${path}`);
  // Once the offer is there, the page has settled wherever it was going:
  // Geonity's `/register` becomes `/login` without leaving the application.
  await app.ibercivisOffer(page).waitFor();
  await navigating(page, () => app.ibercivisOffer(page).click());
}

/**
 * Signs a signed-in Person out of an application, and returns once the
 * browser has been through the Broker and is back on the application's host.
 *
 * Fails when the browser never reaches the Broker, which is a sign-out that
 * leaves the Broker session standing, and when it stays there, which is the
 * Broker asking the Person to confirm (ADR-0025 sends `id_token_hint` so that
 * it does not). A redirect the browser follows without showing it still
 * counts as reaching the Broker: the request is what is watched.
 */
export async function signOutAt(page: Page, app: BrokeredApp): Promise<void> {
  const appHost = new URL(app.base).host;
  const isMain = (frame: Frame) => frame === page.mainFrame();
  let reachedTheBroker = false;
  const toTheBroker = page.waitForRequest((request) => {
    reachedTheBroker ||=
      request.isNavigationRequest() &&
      isMain(request.frame()) &&
      new URL(request.url()).host === BROKER_HOST;
    return reachedTheBroker;
  });
  const back = page.waitForEvent("framenavigated", {
    predicate: (frame) =>
      reachedTheBroker &&
      isMain(frame) &&
      new URL(frame.url()).host === appHost,
  });
  // Observed now, so a failure to reach the Broker below does not leave this
  // wait to reject with nobody listening. Awaiting it later still throws.
  back.catch(() => undefined);

  await app.pressSignOut(page);

  try {
    await toTheBroker;
  } catch (cause) {
    throw new Error(
      `Signing out at ${app.name} never sent the browser to the Broker; it ` +
        `is at ${page.url()}.`,
      { cause },
    );
  }
  try {
    await back;
  } catch (cause) {
    throw new Error(
      `Signing out at ${app.name} reached the Broker and did not come back: ` +
        `the browser is at ${page.url()}.`,
      { cause },
    );
  }
}
