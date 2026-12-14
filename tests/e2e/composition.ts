/**
 * The Brokered Composition as a Person meets it: a real Chromium, a fresh
 * browser per case, and the Broker's pages read by what is on them.
 *
 * Nothing here knows an application. Each one is an entry in `apps.ts`, which
 * is where a new Brokered App is added. ADR-0020 holds what these tests may
 * rest on, and why every address and credential can come from the
 * environment.
 */

import { createHash } from "node:crypto";
import { mkdir, rm } from "node:fs/promises";
import { basename, join } from "node:path";
import { connect } from "node:tls";
import { type Browser, type Page, chromium } from "playwright";
import { expect, onTestFinished } from "vitest";
import { ISSUER, configured } from "../broker.ts";
import { ACCEPTS_THE_TERMS } from "../brokered-app.ts";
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
 *  by name rather than as "the only one there" (ADR-0020). */
export const PERSON: Person = {
  username: setting("BROWSER_TESTS_USERNAME", DEMO_IDENTITY.username),
  password: setting("BROWSER_TESTS_PASSWORD", DEMO_IDENTITY.password),
};

/**
 * The SHA-256 of the public key the Broker's certificate carries, read over a
 * TLS connection Node has verified against the proxy's own certificate
 * authority (vitest.e2e.config.ts adds it).
 *
 * Chromium has no flag that trusts an authority, only one that accepts a
 * named key, and its own trust store is the machine's, which nothing here
 * may change. So Node does the verifying and Chromium is told the one key it
 * vouched for: a certificate anything else presents still fails, and none
 * is accepted that the authority did not sign. Read on every launch, because
 * the proxy renews that certificate on its own.
 */
function brokerKeyPin(): Promise<string> {
  const { hostname, port } = new URL(ISSUER);
  const targetPort = port ? Number(port) : 443;
  return new Promise((resolve, reject) => {
    const socket = connect(
      { host: hostname, port: targetPort, servername: hostname },
      () => {
        const key = socket
          .getPeerX509Certificate()
          ?.publicKey.export({ type: "spki", format: "der" });
        socket.end();
        if (key) resolve(createHash("sha256").update(key).digest("base64"));
        else
          reject(new Error(`The Broker at ${hostname} sent no certificate.`));
      },
    );
    socket.on("error", (cause) =>
      reject(
        new Error(
          `Could not verify the Broker's certificate at ${hostname}:${targetPort}. ` +
            "Is the Broker reachable, and is its certificate authority " +
            "trusted (proxy/data/ca/root.crt locally)?",
          { cause },
        ),
      ),
    );
  });
}

export const launch = async (): Promise<Browser> =>
  chromium.launch({
    args: [`--ignore-certificate-errors-spki-list=${await brokerKeyPin()}`],
  });

/** One visit: a browser context of its own, so no session survives from a
 *  previous case, and a record of every host it sent a request to. */
export interface Visit {
  page: Page;
  /** Hosts this visit has requested anything from, including scripts and
   *  API calls a page makes on its own. */
  requested: Set<string>;
  close: () => Promise<void>;
}

/** Where a failing case leaves what explains it. Git-ignored, because a trace
 *  holds every page the case saw. */
const RESULTS = join(import.meta.dirname, "../../test-results");

/** A directory name for the case running now, readable and unique per case. */
function caseDirectory(): string {
  const { currentTestName, testPath } = expect.getState();
  const name = `${basename(testPath ?? "unknown")} ${currentTestName ?? ""}`;
  return join(RESULTS, name.replace(/[^\w.-]+/g, "-").slice(0, 150));
}

/**
 * Opens a visit for the case running now. Every visit is traced, and the
 * trace and a screenshot of the last page are kept only when the case fails:
 * a step that times out on a runner that is thrown away explains nothing by
 * its message alone. `npx playwright show-trace <trace.zip>` replays it.
 *
 * Recorded on every visit rather than on a failure, because by the time a
 * case is known to have failed its pages are gone.
 */
export async function visit(browser: Browser): Promise<Visit> {
  // English, because the front ends pick their language from the browser and
  // the entries in `apps.ts` read the labels a Person reads.
  const context = await browser.newContext({ locale: "en-US" });
  await context.tracing.start({ screenshots: true, snapshots: true });
  const page = await context.newPage();
  const requested = new Set<string>();
  page.on("request", (request) => requested.add(new URL(request.url()).host));

  const directory = caseDirectory();
  let closing: Promise<void> | undefined;
  const close = (): Promise<void> =>
    (closing ??= (async () => {
      try {
        await mkdir(directory, { recursive: true });
        // The page as the case left it, which is the one a failure points at. A
        // page that has already crashed, closed or hung has nothing to show.
        await page
          .screenshot({
            path: join(directory, "screenshot.png"),
            fullPage: true,
            timeout: 5_000,
          })
          .catch(() => undefined);
        // Guarded too: throwing out of `finally` would mask the failure that
        // sent the case there.
        await context.tracing
          .stop({ path: join(directory, "trace.zip") })
          .catch(() => undefined);
      } finally {
        await context.close().catch(() => undefined);
      }
    })());

  // Runs after the case's own `finally`, or straight away when Vitest times
  // the case out before `finally` can run; calling `close()` here ensures the
  // trace and screenshot are written before `afterAll` closes the browser.
  onTestFinished(async ({ task }) => {
    await close();
    if (task.result?.state !== "fail") {
      await rm(directory, { recursive: true, force: true });
    }
  });

  return { page, requested, close };
}

/**
 * Runs one step of a case under the name of the claim it holds. A failure
 * then reads as the claim that broke, in the spec's vocabulary, with the
 * selector or the timeout underneath it as the detail.
 *
 * The name is the claim in words, prefixed `ADR-NNNN: ` when an ADR decides
 * it. An ADR number is part of a file's name and never reused, and it says
 * why the behaviour is expected. A story number is not cited: the spec
 * numbers its stories for reading, and a renumbered list would leave the name
 * pointing at another story without anything noticing.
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
      `Not answering: ${silent.join(", ")}. The end-to-end tests need the whole ` +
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
  askedToAcceptTerms: boolean;
  askedForConsent: boolean;
}

const passwordField = (page: Page) => page.locator("input[type=password]");
const consentButton = (page: Page) => page.locator("[name=accept]");
const termsButton = (page: Page) => page.locator(`[name=${ACCEPTS_THE_TERMS}]`);

/** What the Broker shows a Person next: its sign-in form, the sign-in
 *  service's terms, its consent screen, or nothing, because the browser is
 *  back on an application's host. */
async function nextOnTheBroker(
  page: Page,
): Promise<"password" | "terms" | "consent" | "left"> {
  if (hostOf(page) !== BROKER_HOST) return "left";
  // A page that redirects straight on shows neither, so leaving the host is
  // the third way out of the wait. A wait that fails first, by timing out or
  // by Playwright refusing the locator, is kept as the cause.
  try {
    return await Promise.race([
      passwordField(page)
        .waitFor()
        .then(() => "password" as const),
      termsButton(page)
        .waitFor()
        .then(() => "terms" as const),
      consentButton(page)
        .waitFor()
        .then(() => "consent" as const),
      page
        .waitForURL((url) => url.host !== BROKER_HOST)
        .then(() => "left" as const),
    ]);
  } catch (cause) {
    throw new Error(
      `Stuck on the Broker at ${page.url()}: no sign-in form, no terms, no ` +
        "consent screen, and no way back to an application.",
      { cause },
    );
  }
}

/**
 * Whether the Broker, now that an application has sent a Person there, asks
 * them for credentials. It fills nothing in, so the Person is left on the
 * Broker's sign-in form when it does. The terms or a consent screen mean the
 * Broker already knew the Person, so it answers no.
 */
export async function brokerAsksForCredentials(page: Page): Promise<boolean> {
  return (await nextOnTheBroker(page)) === "password";
}

/**
 * Follows a Person through the Broker, from the moment an application has
 * sent them there until they are back on an application's host.
 *
 * Given a Person, a sign-in form is filled in as them. Given none, a sign-in
 * form is a failure: a Person already signed in at the Broker is not asked to
 * sign in again. The sign-in service's terms and a consent screen are
 * accepted either way (ADR-0020, ADR-0027).
 */
export async function throughTheBroker(
  page: Page,
  person?: Person,
): Promise<BrokerVisit> {
  const seen: BrokerVisit = {
    askedForPassword: false,
    askedToAcceptTerms: false,
    askedForConsent: false,
  };
  const password = passwordField(page);
  const acceptTerms = termsButton(page);
  const accept = consentButton(page);

  for (let stop = 0; stop < 8; stop += 1) {
    const next = await nextOnTheBroker(page);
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
      case "terms":
        seen.askedToAcceptTerms = true;
        await navigating(page, () => acceptTerms.click());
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
