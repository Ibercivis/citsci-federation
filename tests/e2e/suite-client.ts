/** The Conformance Suite's own client (ADR-0029). The suite serves its address,
 *  because Playwright cannot intercept the target of a redirect. */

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

export interface SuiteSignIn {
  sub: string;
  /** For the sign-out's `id_token_hint`. */
  idToken: string;
  broker: BrokerVisit;
}

/** `localhost` can resolve to either, and the browser chooses. */
const LOOPBACK = ["127.0.0.1", "::1"];

/** The host lacks the address, so the browser cannot try it either. */
const ABSENT_ADDRESS = new Set(["EADDRNOTAVAIL", "EAFNOSUPPORT"]);

function listenOn(server: Server, port: number, host: string): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, () => {
      server.off("error", reject);
      resolve();
    });
  });
}

/** Fails when the port is taken: another program would get the redirect. */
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

/** With no `person`, a sign-in form is a failure, as in `throughTheBroker`. */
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

/** In another tab, with the same Broker session: after a sign-out, the page of
 *  the application can still be navigating, and would cancel the request. */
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

/** With `id_token_hint`, the Broker must not ask the Person to confirm. */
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

/** `clients` has the client of each authorization request, in order. */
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

export const SUITE_CLIENT_ID = CLIENT.id;
