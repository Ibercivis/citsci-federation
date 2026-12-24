/**
 * Drives a real Chromium. Nothing here names an application: each one is a
 * descriptor in `candidates/`. The rules of every test in this folder:
 *
 * - A case fails, and never skips, when an application does not answer. A
 *   skip is a green run that checked nothing.
 * - Each case gets a new browser context. The Broker's session is in the
 *   browser, so the first sign-in of a case is always a real one.
 * - The tests never reset the composition, and they pass on a used one. A reset
 *   takes minutes, deletes what somebody is trying by hand, and hides a fault
 *   that shows only on a second arrival. A claim that holds only on an empty
 *   composition would change this: `pnpm test:e2e` would then do the reset,
 *   never one case.
 */

import { createHash } from "node:crypto";
import { mkdir, rm } from "node:fs/promises";
import { basename, join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { connect } from "node:tls";
import { type Browser, type Page, chromium } from "playwright";
import { expect, onTestFinished } from "vitest";
import { ISSUER, configured } from "../broker.ts";
import { ACCEPTS_THE_TERMS } from "../brokered-app.ts";
import { DEMO_IDENTITY } from "../clients.ts";

export function setting(name: string, fallback: string): string {
  return process.env[name] || fallback;
}

export const BROKER_HOST = new URL(configured("BROKER_ISSUER")).host;

export interface Person {
  username: string;
  password: string;
}

/** Named, never "the only account there": a used composition has others. */
export const PERSON: Person = {
  username: setting("BROWSER_TESTS_USERNAME", DEMO_IDENTITY.username),
  password: setting("BROWSER_TESTS_PASSWORD", DEMO_IDENTITY.password),
};

/**
 * The SHA-256 of the Broker's public key, for Chromium to accept. No flag
 * makes Chromium trust a certificate authority, and its own trust store is the
 * machine's, which the tests must not change. So Node verifies the certificate
 * against the proxy's authority, and Chromium accepts only that key. Read on
 * every launch, because the proxy renews the certificate.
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

export interface Visit {
  page: Page;
  /** Every host, including those of scripts and API calls. */
  requested: Set<string>;
  close: () => Promise<void>;
}

/** Git-ignored: a trace holds every page the case saw. */
const RESULTS = join(import.meta.dirname, "../../test-results");

function caseDirectory(): string {
  const { currentTestName, testPath } = expect.getState();
  const name = `${basename(testPath ?? "unknown")} ${currentTestName ?? ""}`;
  return join(RESULTS, name.replace(/[^\w.-]+/g, "-").slice(0, 150));
}

/**
 * Every visit is traced, because the pages of a failed case are gone by the
 * time it is known to have failed. `npx playwright show-trace <trace.zip>`
 * replays the trace.
 */
export async function visit(browser: Browser): Promise<Visit> {
  // The descriptors read the labels a Person reads, in English.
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
        // A page that has crashed, closed or hung has nothing to show.
        await page
          .screenshot({
            path: join(directory, "screenshot.png"),
            fullPage: true,
            timeout: 5_000,
          })
          .catch(() => undefined);
        // `close` runs in the case's `finally`: an error thrown here would
        // hide the failure of the case.
        await context.tracing
          .stop({ path: join(directory, "trace.zip") })
          .catch(() => undefined);
      } finally {
        await context.close().catch(() => undefined);
      }
    })());

  // When Vitest times a case out, this can run before the case's `finally`.
  // The trace must be written before `afterAll` closes the browser.
  onTestFinished(async ({ task }) => {
    await close();
    if (task.result?.state !== "fail") {
      await rm(directory, { recursive: true, force: true });
    }
  });

  return { page, requested, close };
}

/**
 * Runs one step of a case, and puts the claim it checks before the error. The
 * name starts with `ADR-NNNN: ` when an ADR decides the claim. It never cites a
 * story of the spec, because stories can be renumbered.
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

const ATTEMPTS = 5;
const PAUSE_MS = 1_000;

/** `fetch` says only "fetch failed": the network error is in its `cause`. */
function reasonOf(error: unknown): string {
  if (error instanceof AggregateError) {
    return error.errors.map(reasonOf).join("; ");
  }
  if (!(error instanceof Error)) return String(error);
  return error.cause
    ? `${error.message}: ${reasonOf(error.cause)}`
    : error.message;
}

/** Why `base` does not answer, or `undefined` when it does. */
async function silence(base: string): Promise<string | undefined> {
  try {
    const { status } = await fetch(base, {
      redirect: "manual",
      signal: AbortSignal.timeout(5_000),
    });
    return status < 500 ? undefined : `HTTP ${status}`;
  } catch (error) {
    return reasonOf(error);
  }
}

/** Logs every failed attempt, so that a passing run also shows the fault. */
async function lastingSilence(base: string): Promise<string | undefined> {
  let reason: string | undefined;
  for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
    if (attempt > 1) await sleep(PAUSE_MS);
    reason = await silence(base);
    if (!reason) return undefined;
    console.warn(`${base}, attempt ${attempt} of ${ATTEMPTS}: ${reason}`);
  }
  return `${base} (${reason})`;
}

/** Fails before any case runs, so that a silent address is not reported as a
 *  broken claim. */
export async function requireAnswering(bases: string[]): Promise<void> {
  const found = await Promise.all(bases.map(lastingSilence));
  const silent = found.filter((reason) => reason !== undefined);
  if (silent.length > 0) {
    throw new Error(
      `Not answering: ${silent.join(", ")}. The end-to-end tests need the whole ` +
        "composition: `pnpm apps:up` first.",
    );
  }
}

export const hostOf = (page: Page): string => new URL(page.url()).host;

/** Waits for the next page, so that the page just left is not read as it. */
export async function navigating(
  page: Page,
  action: () => Promise<void>,
): Promise<void> {
  // The address, not a navigation event: a single-page app changes its address
  // without loading a page.
  const before = page.url();
  await action();
  await page.waitForURL((url) => url.href !== before);
}

export interface BrokerVisit {
  askedForPassword: boolean;
  askedToAcceptTerms: boolean;
  askedForConsent: boolean;
}

const passwordField = (page: Page) => page.locator("input[type=password]");
const consentButton = (page: Page) => page.locator("[name=accept]");
const termsButton = (page: Page) => page.locator(`[name=${ACCEPTS_THE_TERMS}]`);

async function nextOnTheBroker(
  page: Page,
): Promise<"password" | "terms" | "consent" | "left"> {
  if (hostOf(page) !== BROKER_HOST) return "left";
  // A page that redirects at once shows none of the three.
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

/** Fills nothing in. The terms or a consent screen mean no: the Broker already
 *  knew the Person. */
export async function brokerAsksForCredentials(page: Page): Promise<boolean> {
  return (await nextOnTheBroker(page)) === "password";
}

/**
 * Goes through the Broker until the browser is back on an application's host.
 * With no `person`, a sign-in form is a failure. The terms and a consent
 * screen are accepted either way (`docs/specs/spec-cutover.md`, "What a
 * Person sees").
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
