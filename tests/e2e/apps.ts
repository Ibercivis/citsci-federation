import { expect } from "vitest";
import type { Frame, Page } from "playwright";
import {
  BROKER_HOST,
  type BrokerVisit,
  type Person,
  navigating,
  throughTheBroker,
} from "./composition.ts";
import type { BrokeredApp } from "./descriptor.ts";
import { SUITE_CLIENT_ID, clientsAskedFor } from "./suite-client.ts";

export async function sendToTheBroker(
  page: Page,
  app: BrokeredApp,
  path: string = app.signInPath,
): Promise<void> {
  await page.goto(`${app.base}${path}`);
  // First, because a closed sign-up page can move on to the sign-in page by
  // itself, and `navigating` would take that for the result of the click.
  await app.ibercivisOffer(page).waitFor();
  await navigating(page, () => app.ibercivisOffer(page).click());
}

/** Watches the requests, because the Broker can redirect back without showing a
 *  page. It stays on a page of its own when it asks the Person to confirm:
 *  `docs/agents/brokered-app-integration.md`, "What a sign-out
 *  does at every application". */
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
  // Without this, a failure to reach the Broker also leaves `back` to reject
  // unhandled. The `await` below still throws.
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

/** A sign-in through the suite's own client would cross nothing. */
export async function asTheCandidate<T>(
  page: Page,
  candidate: BrokeredApp,
  step: () => Promise<T>,
): Promise<T> {
  const { result, clients: asked } = await clientsAskedFor(page, step);
  expect(
    asked,
    `${candidate.name} never sent an authorization request to the Broker`,
  ).not.toHaveLength(0);
  expect(
    asked,
    `${candidate.name} signed in through the Conformance Suite's own client`,
  ).not.toContain(SUITE_CLIENT_ID);
  return result;
}

/** With no `person`, a sign-in form is a failure, as in `throughTheBroker`. */
export async function signInAtTheCandidate(
  page: Page,
  candidate: BrokeredApp,
  person?: Person,
): Promise<BrokerVisit> {
  return asTheCandidate(page, candidate, async () => {
    await sendToTheBroker(page, candidate);
    const broker = await throughTheBroker(page, person);
    await candidate.arrive(page);
    return broker;
  });
}

/** Without a real sign-in first, a later arrival with no sign-in form proves
 *  nothing. */
export function expectARealSignIn(broker: BrokerVisit): void {
  expect(broker.askedForPassword, "asked for a password").toBe(true);
}
