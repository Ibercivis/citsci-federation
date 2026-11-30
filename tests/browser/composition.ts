/**
 * The Brokered Composition as a Person meets it: a real Chromium, a fresh
 * browser per case, and the Broker's pages read by what is on them.
 *
 * Nothing here knows an application. Each one is an entry in `apps.ts`, which
 * is where a new Brokered App is added. ADR-0019 holds what these tests may
 * rest on: a composition that has been used before, a named Person, and
 * consent that may or may not be asked for.
 *
 * Every address and every credential is read from the environment, with the
 * composition's own values as defaults, so the same tests can be pointed at a
 * public address by configuration alone.
 */

import { type Browser, type Page, chromium } from "playwright";
import { configured } from "../broker.ts";
import { DEMO_IDENTITY } from "../clients.ts";

/** A value the environment may override, and the composition's own otherwise. */
export function setting(name: string, fallback: string): string {
  return process.env[name] || fallback;
}

export const BROKER_HOST = new URL(configured("BROKER_ISSUER")).host;

/** Somebody who signs in at the Broker. */
export interface Person {
  username: string;
  password: string;
}

/** The Person these tests sign in as: the testing realm's `demo` Identity,
 *  by name rather than as "the only one there" (ADR-0019). */
export const PERSON: Person = {
  username: setting("BROWSER_TESTS_USERNAME", DEMO_IDENTITY.username),
  password: setting("BROWSER_TESTS_PASSWORD", DEMO_IDENTITY.password),
};

export const launch = (): Promise<Browser> => chromium.launch();

/** One visit: a browser context of its own, so no session survives from a
 *  previous case, and a record of every host it sent a request to. */
export interface Visit {
  page: Page;
  /** Hosts this visit has requested anything from, including scripts and
   *  API calls a page makes on its own. */
  requested: Set<string>;
  close: () => Promise<void>;
}

export async function visit(browser: Browser): Promise<Visit> {
  // English, because the front ends pick their language from the browser and
  // the entries in `apps.ts` read the labels a Person reads.
  const context = await browser.newContext({ locale: "en-US" });
  const page = await context.newPage();
  const requested = new Set<string>();
  page.on("request", (request) => requested.add(new URL(request.url()).host));
  return { page, requested, close: () => context.close() };
}

/**
 * Runs one step of a case under the name of the claim it holds. A failure
 * then reads as the claim that broke, in the spec's vocabulary, with the
 * selector or the timeout underneath it as the detail.
 */
export async function claim<T>(
  name: string,
  step: () => Promise<T>,
): Promise<T> {
  try {
    return await step();
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`${name}\n\n${detail}`, { cause: error });
  }
}

/**
 * Fails before any case runs when an address does not answer, saying which
 * one. A case that timed out on a page that never loaded would name a claim
 * that nobody broke.
 */
export async function requireAnswering(bases: string[]): Promise<void> {
  const silent: string[] = [];
  for (const base of bases) {
    const answered = await fetch(base, {
      redirect: "manual",
      signal: AbortSignal.timeout(5_000),
    })
      .then((response) => response.status < 500)
      .catch(() => false);
    if (!answered) silent.push(base);
  }
  if (silent.length > 0) {
    throw new Error(
      `Not answering: ${silent.join(", ")}. The browser tests need the whole ` +
        "composition: `pnpm apps:up` first.",
    );
  }
}

export const hostOf = (page: Page): string => new URL(page.url()).host;

/** Does what submits a page and waits for the page it leads to, so the page
 *  that was just left is never read as the next one. */
export async function navigating(
  page: Page,
  action: () => Promise<void>,
): Promise<void> {
  // The address rather than a navigation event: a single-page app changes its
  // own address without leaving, and that is not the page being left.
  const before = page.url();
  await action();
  await page.waitForURL((url) => url.href !== before);
}

/** What the Broker asked for between an application sending a Person off and
 *  taking them back. */
export interface BrokerVisit {
  askedForPassword: boolean;
  askedForConsent: boolean;
}

/**
 * Follows a Person through the Broker, from the moment an application has
 * sent them there until they are back on an application's host.
 *
 * Given a Person, a sign-in form is filled in as them. Given none, a sign-in
 * form is a failure: that is the second sign-in story 14 says a Person is not
 * asked for. A consent screen is accepted either way, because the Broker asks
 * once per Person and application and a used composition may already hold the
 * answer (ADR-0019).
 *
 * What counts as a sign-in form is a password field on the Broker's host,
 * which is what a Person would call being asked to sign in.
 */
export async function throughTheBroker(
  page: Page,
  person?: Person,
): Promise<BrokerVisit> {
  const seen: BrokerVisit = { askedForPassword: false, askedForConsent: false };
  const password = page.locator("input[type=password]");
  const accept = page.locator("[name=accept]");

  for (let stop = 0; stop < 8; stop += 1) {
    if (hostOf(page) !== BROKER_HOST) return seen;

    // A page that redirects straight on shows neither, so leaving the host is
    // the third way out of the wait. A wait that fails first, by timing out or
    // by Playwright refusing the locator, is kept as the cause.
    let next: "password" | "consent" | "left";
    try {
      next = await Promise.race([
        password.waitFor().then(() => "password" as const),
        accept.waitFor().then(() => "consent" as const),
        page
          .waitForURL((url) => url.host !== BROKER_HOST)
          .then(() => "left" as const),
      ]);
    } catch (cause) {
      throw new Error(
        `Stuck on the Broker at ${page.url()}: no sign-in form, no consent ` +
          "screen, and no way back to an application.",
        { cause },
      );
    }

    switch (next) {
      case "left":
        return seen;
      case "password":
        if (!person) {
          throw new Error(
            `The Broker served a sign-in form at ${page.url()} to a Person ` +
              "who had already signed in.",
          );
        }
        if (seen.askedForPassword) {
          throw new Error(
            `The Broker served its sign-in form again at ${page.url()}: it ` +
              `refused ${person.username}'s password.`,
          );
        }
        seen.askedForPassword = true;
        await page.locator("input[name=username]").fill(person.username);
        await password.fill(person.password);
        await navigating(page, () => password.press("Enter"));
        break;
      case "consent":
        seen.askedForConsent = true;
        await navigating(page, () => accept.click());
        break;
      default: {
        const unhandled: never = next;
        throw new Error(`No step for ${String(unhandled)} on the Broker.`);
      }
    }
  }
  throw new Error(
    `Still on the Broker after eight pages, at ${page.url()}. A loop is not a ` +
      "refusal, so this says so rather than reporting one.",
  );
}
