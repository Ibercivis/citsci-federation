/**
 * The Conformance Suite's own client, driven in the candidate's browser: the
 * second party of every crossing the suite checks (ADR-0029).
 *
 * It does what a relying party does and nothing an application adds: an
 * authorization request, the code redeemed, the ID token verified, and a
 * sign-out with its `id_token_hint`. Whatever it finds is the Broker's answer,
 * so a crossing that fails here fails at the candidate or at the Broker, never
 * at a second application.
 *
 * The client's address is served by the suite itself, on the host's loopback,
 * while a candidate is being checked (`openTheSuitesClient`). The page it
 * serves is blank: the code is read off the address, not off the page.
 * Answering inside the browser instead would not work, because Playwright
 * does not intercept the target of a redirect, and the Broker reaches the
 * callback by one.
 */

import { randomBytes } from "node:crypto";
import { type Server, createServer } from "node:http";
import type { Page, Request } from "playwright";
import { fetchDiscovery } from "../broker.ts";
import { createPkce, redeemCode, verifyIdToken } from "../brokered-app.ts";
import { CONFORMANCE_SUITE_CLIENT } from "../clients.ts";
import {
  type BrokerVisit,
  type Person,
  throughTheBroker,
} from "./composition.ts";

const CLIENT = CONFORMANCE_SUITE_CLIENT;
const HOME = new URL(CLIENT.redirectUri).origin;

/** What a sign-in through the suite's client leaves it holding. */
export interface SuiteSignIn {
  /** The Person Identifier, as the ID token's `sub` carries it. */
  sub: string;
  /** Kept for the sign-out's `id_token_hint` (ADR-0025). */
  idToken: string;
  /** What the Broker asked for on the way. */
  broker: BrokerVisit;
}

/** The loopback addresses `localhost` may resolve to. Each one this host has
 *  is listened on, because which one the browser tries first is its
 *  resolver's choice. */
const LOOPBACK = ["127.0.0.1", "::1"];

/** What binding an address answers when the host lacks it: an IPv4-only
 *  host, or a container started without IPv6. The browser cannot try an
 *  address the host lacks either, so it is skipped. */
const ABSENT_ADDRESS = new Set(["EADDRNOTAVAIL", "EAFNOSUPPORT"]);

/** Listens on one address, or rejects with the reason it could not. */
function listenOn(server: Server, port: number, host: string): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, () => {
      server.off("error", reject);
      resolve();
    });
  });
}

/**
 * Serves the client's address until the returned function is called: a blank
 * page for every request, which is all a callback needs.
 *
 * Fails when the port is taken, naming it, rather than letting the Broker's
 * redirect land on whatever holds it. A loopback address the host lacks is
 * skipped, so long as one is left to listen on.
 */
export async function openTheSuitesClient(): Promise<() => Promise<void>> {
  const port = Number(new URL(HOME).port);
  const servers: Server[] = [];
  for (const host of LOOPBACK) {
    const server = createServer((_request, response) => {
      response.writeHead(200, { "content-type": "text/html" });
      response.end("<!doctype html><title>Conformance Suite</title>");
    });
    try {
      await listenOn(server, port, host);
      servers.push(server);
    } catch (cause) {
      const code = (cause as NodeJS.ErrnoException).code ?? "";
      if (ABSENT_ADDRESS.has(code)) continue;
      await closeAll(servers);
      throw new Error(
        `The Conformance Suite could not serve its client's address, ${HOME}, ` +
          `on ${host}: ${code || String(cause)}.` +
          (code === "EADDRINUSE"
            ? " Something else is listening on that port."
            : ""),
        { cause },
      );
    }
  }
  if (servers.length === 0) {
    throw new Error(
      `The Conformance Suite could not serve its client's address, ${HOME}: ` +
        `this host has none of the loopback addresses ${LOOPBACK.join(", ")}.`,
    );
  }
  return () => closeAll(servers);
}

async function closeAll(servers: Server[]): Promise<void> {
  await Promise.all(
    servers
      .filter((server) => server.listening)
      .map(
        (server) =>
          new Promise<void>((resolve) => {
            server.close(() => resolve());
            server.closeAllConnections();
          }),
      ),
  );
}

const randomValue = (): string => randomBytes(16).toString("base64url");

/** Sends the browser to the Broker as the suite's client, and returns what
 *  the request was sent with. */
async function requestAuthorization(
  page: Page,
  extra: Record<string, string> = {},
): Promise<{ state: string; nonce: string; verifier: string }> {
  const { authorization_endpoint } = await fetchDiscovery();
  const { verifier, challenge } = createPkce("S256");
  const state = randomValue();
  const nonce = randomValue();
  const query = new URLSearchParams({
    client_id: CLIENT.id,
    redirect_uri: CLIENT.redirectUri,
    response_type: "code",
    scope: "openid",
    state,
    nonce,
    code_challenge: challenge,
    code_challenge_method: "S256",
    ...extra,
  });
  await page.goto(`${authorization_endpoint}?${query.toString()}`);
  return { state, nonce, verifier };
}

/** The callback's query, once the browser is back at the client's address. */
async function callback(page: Page, state: string): Promise<URLSearchParams> {
  await page.waitForURL((url) => url.origin === HOME);
  const answer = new URL(page.url()).searchParams;
  if (answer.get("state") !== state) {
    throw new Error(
      `The Broker came back to the suite's client with another request's ` +
        `state: ${page.url()}`,
    );
  }
  return answer;
}

/**
 * Signs in through the suite's client, in this browser.
 *
 * Given a Person, a sign-in form is filled in as them. Given none, a sign-in
 * form is a failure: the Person was meant to arrive already signed in. A
 * consent screen is accepted either way (ADR-0020).
 */
export async function signInThroughTheSuite(
  page: Page,
  person?: Person,
): Promise<SuiteSignIn> {
  const { state, nonce, verifier } = await requestAuthorization(page);
  const broker = await throughTheBroker(page, person);
  const answer = await callback(page, state);

  const code = answer.get("code");
  if (!code) {
    throw new Error(
      `The Broker sent the suite's client no code: ${page.url()}`,
    );
  }
  const { status, body } = await redeemCode(CLIENT, {
    code,
    code_verifier: verifier,
  });
  const idToken = body.id_token;
  if (status !== 200 || !idToken) {
    throw new Error(
      `The Broker would not redeem the suite's code: ${status} ` +
        JSON.stringify(body),
    );
  }
  const claims = await verifyIdToken(idToken, CLIENT);
  if (claims.nonce !== nonce) {
    throw new Error("The ID token carries another request's nonce.");
  }
  if (typeof claims.sub !== "string") {
    throw new Error("The ID token carries no sub.");
  }
  return { sub: claims.sub, idToken, broker };
}

/**
 * Whether this browser holds a Broker session, asked without showing the
 * Person anything: an authorization request with `prompt=none`, answered with
 * a code only when it does.
 *
 * Asked from a tab of its own in the same browser. The session is the
 * browser's, not the tab's, and an application's page may still be
 * navigating on its own after a sign-out, which would cut the request short.
 */
export async function asksSilently(
  page: Page,
): Promise<"signed in" | "login_required"> {
  const tab = await page.context().newPage();
  try {
    const { state } = await requestAuthorization(tab, { prompt: "none" });
    const answer = await callback(tab, state);
    if (answer.has("code")) return "signed in";
    if (answer.get("error") === "login_required") return "login_required";
    throw new Error(`prompt=none answered ${tab.url()}`);
  } finally {
    await tab.close();
  }
}

/**
 * Signs out through the suite's client, with the ID token it kept as
 * `id_token_hint`, and returns once the Broker has sent the browser back.
 *
 * Fails when the browser stays on the Broker, which is the Broker asking the
 * Person to confirm: the hint is there so that it does not (ADR-0025).
 */
export async function signOutThroughTheSuite(
  page: Page,
  idToken: string,
): Promise<void> {
  const { end_session_endpoint } = await fetchDiscovery();
  const query = new URLSearchParams({
    id_token_hint: idToken,
    post_logout_redirect_uri: HOME,
  });
  await page.goto(`${end_session_endpoint}?${query.toString()}`);
  try {
    await page.waitForURL((url) => url.origin === HOME, { timeout: 10_000 });
  } catch (cause) {
    throw new Error(
      `Signing out through the suite's client did not come back: the ` +
        `browser is at ${page.url()}.`,
      { cause },
    );
  }
}

/**
 * Runs a step and returns what it returned, with the client of every
 * authorization request the browser sent the Broker meanwhile, in order.
 *
 * The suite asks it of every sign-in at the candidate: a candidate signing in
 * through the suite's own client would cross nothing (ADR-0029).
 */
export async function clientsAskedFor<T>(
  page: Page,
  step: () => Promise<T>,
): Promise<{ result: T; clients: string[] }> {
  const { authorization_endpoint } = await fetchDiscovery();
  const endpoint = new URL(authorization_endpoint);
  const seen: string[] = [];
  const listen = (request: Request) => {
    if (!request.isNavigationRequest()) return;
    const url = new URL(request.url());
    if (url.origin !== endpoint.origin || url.pathname !== endpoint.pathname) {
      return;
    }
    seen.push(url.searchParams.get("client_id") ?? "");
  };
  page.on("request", listen);
  try {
    return { result: await step(), clients: seen };
  } finally {
    page.off("request", listen);
  }
}

/** The suite's client id, for a case that checks a candidate never asks for
 *  it. */
export const SUITE_CLIENT_ID = CLIENT.id;
