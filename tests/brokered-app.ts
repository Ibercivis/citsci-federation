/**
 * A stand-in Brokered App (`README.md`, "How this is tested"). It reads every
 * address of the Broker from discovery. Only `pageTitleOf`, `marksOn` and
 * `pageComplaint` read element ids of Keycloak's pages.
 */

import { createHash, randomBytes } from "node:crypto";
import { type Document, Element, type Node, Text, Window } from "happy-dom";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { type Client, DEMO_IDENTITY } from "./clients.ts";
import { ISSUER, fetchDiscovery } from "./broker.ts";

export type ChallengeMethod = "S256" | "plain";

export interface Pkce {
  verifier: string;
  challenge: string;
  method: ChallengeMethod;
}

const base64url = (input: Buffer): string => input.toString("base64url");

export function createPkce(method: ChallengeMethod = "S256"): Pkce {
  const verifier = base64url(randomBytes(32));
  const challenge =
    method === "S256"
      ? base64url(createHash("sha256").update(verifier).digest())
      : verifier;
  return { verifier, challenge, method };
}

/**
 * Follows no redirect, so that the code can be read off the Location header.
 * Cookies are kept per host, because a sign-in through another Identity Source
 * visits two servers. It runs no JavaScript: `tests/e2e/` has the real browser.
 */
export class Browser {
  private readonly jars = new Map<string, Map<string, string>>();

  private cookieHeader(url: string): Record<string, string> {
    const jar = this.jars.get(new URL(url).host);
    if (!jar || jar.size === 0) return {};
    return { cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; ") };
  }

  private remember(url: string, response: Response): void {
    const host = new URL(url).host;
    const jar = this.jars.get(host) ?? new Map<string, string>();
    this.jars.set(host, jar);
    for (const cookie of response.headers.getSetCookie()) {
      const pair = cookie.split(";", 1)[0] ?? "";
      const eq = pair.indexOf("=");
      if (eq > 0) jar.set(pair.slice(0, eq), pair.slice(eq + 1));
    }
  }

  async get(url: string): Promise<Response> {
    const response = await fetch(url, {
      redirect: "manual",
      headers: this.cookieHeader(url),
    });
    this.remember(url, response);
    return response;
  }

  async postForm(url: string, form: Record<string, string>): Promise<Response> {
    const response = await fetch(url, {
      method: "POST",
      redirect: "manual",
      headers: {
        ...this.cookieHeader(url),
        "content-type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams(form).toString(),
    });
    this.remember(url, response);
    return response;
  }
}

export async function requestAuthorization(
  browser: Browser,
  client: Client,
  params: Record<string, string>,
): Promise<Response> {
  const { authorization_endpoint } = await fetchDiscovery();
  const query = new URLSearchParams({
    client_id: client.id,
    redirect_uri: client.redirectUri,
    response_type: "code",
    scope: "openid",
    state: base64url(randomBytes(8)),
    ...params,
  });
  return browser.get(`${authorization_endpoint}?${query.toString()}`);
}

/** A request that the Broker accepts from every client: the realm asks a public
 *  client for a nonce too. */
export function requestSignIn(
  browser: Browser,
  client: Client,
  {
    pkce = createPkce("S256"),
    params = {},
  }: { pkce?: Pkce; params?: Record<string, string> } = {},
): Promise<Response> {
  return requestAuthorization(browser, client, {
    nonce: base64url(randomBytes(8)),
    code_challenge: pkce.challenge,
    code_challenge_method: pkce.method,
    ...params,
  });
}

/** A form on the page can submit to a path relative to `url`. */
export interface Page {
  url: string;
  html: string;
}

export interface HtmlForm {
  action: string;
  fields: Record<string, string>;
  /** Apart from `fields`, because a browser sends only the control that is
   *  pressed. The consent form has `accept` and `cancel`: sending both is a No. */
  controls: Record<string, string>;
}

/** One for every page: a window per page runs out of memory
 *  (`docs/notes/2026-11-26-reading-the-brokers-pages.md`). */
const window = new Window({ settings: { disableJavaScriptEvaluation: true } });
const reader = new window.DOMParser();

const parse = (html: string): Document =>
  reader.parseFromString(html, "text/html");

/** A space goes where a tag was, and not between two text nodes. */
function textUnder(node: Node): string {
  const parts: string[] = [];
  const walk = (parent: Node): void => {
    for (const child of parent.childNodes) {
      if (child instanceof Text) {
        parts.push(child.data);
        continue;
      }
      parts.push(" ");
      if (
        child instanceof Element &&
        child.localName !== "script" &&
        child.localName !== "style"
      ) {
        walk(child);
        parts.push(" ");
      }
    }
  };
  walk(node);
  return parts.join("").replace(/\s+/g, " ").trim();
}

const PRESSABLE = new Set(["submit", "button", "image"]);

/** The names are in `sign-in-terms.ftl`. */
export const ACCEPTS_THE_TERMS = "accept-terms";
const DECLINES_THE_TERMS = "decline-terms";

export function formsOn(page: Page): HtmlForm[] {
  return [...parse(page.html).querySelectorAll("form")].map((form) => {
    const fields: Record<string, string> = {};
    const controls: Record<string, string> = {};
    for (const input of form.querySelectorAll("input")) {
      const name = input.getAttribute("name");
      if (!name) continue;
      const type = (input.getAttribute("type") ?? "text").toLowerCase();
      // Unchecked boxes are omitted; a checked one with no `value` sends "on".
      const box = type === "checkbox" || type === "radio";
      if (box && !input.hasAttribute("checked")) continue;
      const into = PRESSABLE.has(type) ? controls : fields;
      into[name] = input.getAttribute("value") ?? (box ? "on" : "");
    }
    // A button with no `type` submits, and one with no `value` sends "".
    for (const button of form.querySelectorAll("button")) {
      const name = button.getAttribute("name");
      if (name && button.getAttribute("type")?.toLowerCase() !== "button") {
        controls[name] = button.getAttribute("value") ?? "";
      }
    }
    const action = form.getAttribute("action") ?? "";
    return { action: new URL(action, page.url).href, fields, controls };
  });
}

function anchorsIn(html: string): Array<{ text: string; href: string }> {
  return [...parse(html).querySelectorAll("a[href]:not([href=''])")].map(
    (anchor) => ({
      text: textUnder(anchor),
      href: anchor.getAttribute("href") ?? "",
    }),
  );
}

export function linksOn(page: Page): Array<{ text: string; href: string }> {
  return anchorsIn(page.html).map((link) => ({
    text: link.text,
    href: new URL(link.href, page.url).href,
  }));
}

export const stylesheetsOn = (page: Page): string[] =>
  [...parse(page.html).querySelectorAll('link[rel="stylesheet"]')].map(
    (link) => new URL(link.getAttribute("href") ?? "", page.url).href,
  );

export const imagesOn = (
  page: Page,
): Array<{ src: string; className: string }> =>
  [...parse(page.html).querySelectorAll("img")].map((image) => ({
    src: new URL(image.getAttribute("src") ?? "", page.url).href,
    className: image.getAttribute("class") ?? "",
  }));

export const pageTitleOf = (page: Page): string =>
  (parse(page.html).querySelector("#kc-page-title")?.textContent ?? "")
    .replace(/\s+/g, " ")
    .trim();

export const linkTextsOn = (html: string): string[] =>
  anchorsIn(html).map((link) => link.text);

/** Found by element id, because a mark has no text to find it by. `offered` is
 *  each `<source>`, by its media query. */
export function marksOn(
  page: Page,
  alias: string,
): { drawn: string; offered: Record<string, string> } {
  const button = parse(page.html).querySelector(`a#social-${alias}`);
  if (!button) {
    throw new Error(`The sign-in page offers no button for ${alias}.`);
  }
  const drawn = button.querySelector("img")?.getAttribute("src");
  if (!drawn) {
    throw new Error(`The ${alias} button draws no image.`);
  }
  return {
    drawn,
    offered: Object.fromEntries(
      [...button.querySelectorAll("source")].map((source) => [
        source.getAttribute("media") ?? "",
        source.getAttribute("srcset") ?? "",
      ]),
    ),
  };
}

export interface Arrival {
  /** The name of the source on the sign-in page. Without one, the Person signs
   *  in on the Broker's own form. */
  through?: string;
  username: string;
  password: string;
  /** The answer when the Broker asks for an address to confirm by mail
   *  (ADR-0004). Without one, the flow stops at that page. */
  address?: string;
  /** Typed over the address on the review page. No source affirmed it
   *  (`issue #182`). */
  typesOnReview?: string;
  declinesTerms?: boolean;
}

type Question =
  | {
      asks:
        | "sign-in"
        | "terms"
        | "consent"
        | "give-an-address"
        | "review-the-profile";
      form: HtmlForm;
    }
  | { asks: "choose-source"; href: string };

function question(page: Page, arrival: Arrival): Question | null {
  if (arrival.through) {
    // The page can put "Sign in with" before the name.
    const name = arrival.through;
    const source = linksOn(page).find((link) => link.text.includes(name));
    if (source) return { asks: "choose-source", href: source.href };
  }
  const forms = formsOn(page);
  // The Broker's own sign-in form, or the one of an Identity Source.
  const signIn = forms.find(
    (form) => "username" in form.fields && "password" in form.fields,
  );
  if (signIn) return { asks: "sign-in", form: signIn };
  const terms = termsFormOn(page);
  if (terms) return { asks: "terms", form: terms };
  const consent = forms.find((form) => "accept" in form.controls);
  if (consent) return { asks: "consent", form: consent };
  // Two pages ask for an address. This one asks for nothing else: the Broker
  // has no address for this Person. The review page below asks for names too.
  const address = forms.find(
    (form) => "email" in form.fields && !("firstName" in form.fields),
  );
  if (address && arrival.address) {
    return { asks: "give-an-address", form: address };
  }
  const review = forms.find(
    (form) => "email" in form.fields && "firstName" in form.fields,
  );
  if (review && arrival.typesOnReview) {
    return { asks: "review-the-profile", form: review };
  }
  return null;
}

export const readableTextOf = (html: string): string => textUnder(parse(html));

export function termsFormOn(page: Page): HtmlForm | undefined {
  return formsOn(page).find((form) => ACCEPTS_THE_TERMS in form.controls);
}

function pageComplaint({ html }: Page): string {
  const messages = [...html.matchAll(/id="input-error[^"]*"[^>]*>([^<]+)</g)]
    .map((match) => match[1]?.trim())
    .filter(Boolean);
  const heading = /<h1[^>]*id="kc-page-title"[^>]*>([^<]+)</.exec(html);
  const asksFor = /name="(firstName|lastName|email|password-new)"/.exec(html);
  return [
    heading?.[1] ? `Page: ${heading[1].trim()}` : "",
    messages.length ? `Errors: ${messages.join(" | ")}` : "",
    asksFor?.[1] ? `Asks for field: ${asksFor[1]}` : "",
    // A refusal that the realm words itself is in none of the lines above.
    `Says: ${readableTextOf(html)}`,
  ]
    .filter(Boolean)
    .join("\n");
}

function submit(
  browser: Browser,
  form: HtmlForm,
  typed: Record<string, string> = {},
  pressed?: string,
): Promise<Response> {
  const control =
    pressed === undefined ? {} : { [pressed]: form.controls[pressed] ?? "" };
  return browser.postForm(form.action, {
    ...form.fields,
    ...typed,
    ...control,
  });
}

export type Landing =
  | { at: "the application"; location: string }
  | { at: "a page"; page: Page };

const MAX_HOPS = 10;

/** Compared part by part, because the origin of every custom scheme is
 *  `"null"`: by origin, `another.app:/oauth2redirect` would pass for the
 *  callback of a mobile client (ADR-0022). */
function isCallbackOf(client: Client, address: URL): boolean {
  const callback = new URL(client.redirectUri);
  return (
    address.protocol === callback.protocol &&
    address.host === callback.host &&
    address.pathname === callback.pathname
  );
}

/** Stops at the client's callback, not at the first redirect that leaves the
 *  Broker: a Person who arrives through another Identity Source leaves the
 *  Broker in the middle of the flow and comes back. */
export async function follow(
  browser: Browser,
  response: Response,
  client: Client,
): Promise<Landing> {
  let current = response;
  for (let hop = 0; hop < MAX_HOPS; hop += 1) {
    const location = current.headers.get("location");
    if (!location) {
      const page = { url: current.url, html: await current.text() };
      return { at: "a page", page };
    }
    const target = new URL(location, current.url);
    if (isCallbackOf(client, target)) {
      return { at: "the application", location: target.href };
    }
    current = await browser.get(target.href);
  }
  throw new Error(
    `The Broker redirected more than ${MAX_HOPS} times without reaching a ` +
      "page or the application. A redirect loop is not a refusal, so this " +
      "says so rather than reporting one.",
  );
}

export interface Asked {
  kind: Question["asks"];
  html: string;
}

type Dialogue =
  | { outcome: "redirected"; location: string; asked: Asked[] }
  | { outcome: "stuck"; complaint: string; asked: Asked[] };

/** Choose a source, sign in there, review the profile, give an address, accept
 *  the terms, and consent. */
const MOST_QUESTIONS_ASKED = 6;

const DEMO_ARRIVAL: Arrival = {
  username: DEMO_IDENTITY.username,
  password: DEMO_IDENTITY.password,
};

function answer(
  browser: Browser,
  asking: Question,
  arrival: Arrival,
): Promise<Response> {
  if (asking.asks === "choose-source") return browser.get(asking.href);
  if (asking.asks === "sign-in") {
    return submit(
      browser,
      asking.form,
      { username: arrival.username, password: arrival.password },
      "login",
    );
  }
  if (asking.asks === "give-an-address") {
    // The submit button of this form has no name, so nothing is pressed.
    return submit(browser, asking.form, { email: arrival.address ?? "" });
  }
  if (asking.asks === "review-the-profile") {
    // The names can go back empty: `docs/broker/registration.md`, "Names are
    // optional".
    return submit(browser, asking.form, {
      email: arrival.typesOnReview ?? "",
    });
  }
  if (asking.asks === "terms") {
    return submit(
      browser,
      asking.form,
      {},
      arrival.declinesTerms ? DECLINES_THE_TERMS : ACCEPTS_THE_TERMS,
    );
  }
  return submit(browser, asking.form, {}, "accept");
}

/** The grant screen may not appear: `docs/broker/clients.md`, "A grant is
 *  remembered per application". */
async function completeDialogue(
  browser: Browser,
  firstPage: Page,
  client: Client,
  arrival: Arrival,
): Promise<Dialogue> {
  let page = firstPage;
  const asked: Asked[] = [];
  for (let step = 0; step < MOST_QUESTIONS_ASKED; step += 1) {
    const asking = question(page, arrival);
    if (!asking) {
      return { outcome: "stuck", complaint: pageComplaint(page), asked };
    }
    asked.push({ kind: asking.asks, html: page.html });

    const response = await answer(browser, asking, arrival);
    const landing = await follow(browser, response, client);
    if (landing.at === "the application") {
      return { outcome: "redirected", location: landing.location, asked };
    }
    page = landing.page;
  }
  return { outcome: "stuck", complaint: pageComplaint(page), asked };
}

export interface TokenResponse {
  status: number;
  body: Record<string, string>;
}

export async function postToken(
  form: Record<string, string>,
  basicAuth?: { id: string; secret: string },
): Promise<TokenResponse> {
  const { token_endpoint } = await fetchDiscovery();
  const credentials = basicAuth
    ? {
        authorization: `Basic ${Buffer.from(
          `${encodeURIComponent(basicAuth.id)}:${encodeURIComponent(basicAuth.secret)}`,
        ).toString("base64")}`,
      }
    : {};
  const response = await fetch(token_endpoint, {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      ...credentials,
    },
    body: new URLSearchParams(form).toString(),
  });
  return {
    status: response.status,
    body: (await response.json()) as Record<string, string>,
  };
}

/** The library of the Brokered App chooses which one it sends. With "in the
 *  header alone", the form does not name the client: x/oauth2 sends it so. */
export type ClientAuth =
  | "in the form"
  | "in the header"
  | "in the header alone";

/** What a redemption adds to the form, and the credentials of its header. */
interface Authenticating {
  form: Record<string, string>;
  header?: { id: string; secret: string };
}

export async function redeemCode(
  client: Client,
  form: Record<string, string>,
  clientAuth: ClientAuth = "in the form",
): Promise<TokenResponse> {
  const { id, redirectUri, secret } = client;
  const named = { client_id: id };
  // A public client has no secret, so it names itself in the form alone.
  const authenticating: Authenticating =
    secret === undefined
      ? { form: named }
      : (
          {
            "in the form": { form: { ...named, client_secret: secret } },
            "in the header": { form: named, header: { id, secret } },
            "in the header alone": { form: {}, header: { id, secret } },
          } satisfies Record<ClientAuth, Authenticating>
        )[clientAuth];

  return postToken(
    {
      grant_type: "authorization_code",
      redirect_uri: redirectUri,
      ...authenticating.form,
      ...form,
    },
    authenticating.header,
  );
}

export async function refresh(
  client: Client,
  refreshToken: string,
): Promise<TokenResponse> {
  // The Broker refuses an empty token too, so a case that expects a refusal
  // would pass.
  if (!refreshToken) {
    throw new Error("This sign-in was issued no refresh token to spend.");
  }
  return postToken({
    grant_type: "refresh_token",
    client_id: client.id,
    refresh_token: refreshToken,
    ...(client.secret === undefined ? {} : { client_secret: client.secret }),
  });
}

let keys: ReturnType<typeof createRemoteJWKSet> | undefined;

async function issuerKeys(): Promise<ReturnType<typeof createRemoteJWKSet>> {
  if (!keys) {
    const { jwks_uri } = await fetchDiscovery();
    keys = createRemoteJWKSet(new URL(jwks_uri));
  }
  return keys;
}

export async function verifyIdToken(
  idToken: string,
  client: Client,
): Promise<Record<string, unknown>> {
  const { payload } = await jwtVerify(idToken, await issuerKeys(), {
    issuer: ISSUER,
    audience: client.id,
  });
  return payload;
}

/** Why the client is in the audience: `docs/broker/clients.md`, "An audience
 *  per client". */
export async function verifyAccessToken(
  accessToken: string,
  client: Client,
): Promise<Record<string, unknown>> {
  const { payload } = await jwtVerify(accessToken, await issuerKeys(), {
    issuer: ISSUER,
    audience: client.id,
  });
  return payload;
}

export interface JsonResponse {
  status: number;
  body: Record<string, unknown>;
}

export async function userinfo(accessToken: string): Promise<JsonResponse> {
  const { userinfo_endpoint } = await fetchDiscovery();
  const response = await fetch(userinfo_endpoint, {
    headers: { authorization: `Bearer ${accessToken}` },
  });
  // If the session has ended, the refusal is in the WWW-Authenticate header
  // and there is no body.
  const text = await response.text();
  return {
    status: response.status,
    body: text ? (JSON.parse(text) as Record<string, unknown>) : {},
  };
}

export async function introspect(
  client: Client,
  token: string,
): Promise<JsonResponse> {
  if (!client.secret) {
    throw new Error(
      `${client.id} holds no secret, so it cannot authenticate to introspect.`,
    );
  }
  const { introspection_endpoint } = await fetchDiscovery();
  const response = await fetch(introspection_endpoint, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      token,
      client_id: client.id,
      client_secret: client.secret,
    }).toString(),
  });
  return {
    status: response.status,
    body: (await response.json()) as Record<string, unknown>,
  };
}

/**
 * An implicit response has its tokens in the fragment, with no `error` and no
 * code. `token-in-fragment` gives it a name, so that no case takes it for a
 * refusal.
 */
type NoCode =
  | { outcome: "refused-at-authorization"; error: string | null }
  | { outcome: "refused-in-the-browser"; complaint: string }
  | { outcome: "token-in-fragment"; location: string }
  | { outcome: "redirected-without-error"; location: string };

export type Attempt =
  | {
      outcome: "authenticated";
      claims: Record<string, unknown>;
      idToken: string;
      accessToken: string;
      refreshToken: string;
      asked: Asked[];
    }
  | { outcome: "refused-at-token"; status: number; error: string | null }
  | NoCode;

export interface AttemptOptions {
  pkce?: Pkce | null;
  /** `null` sends none. If absent, a fresh one. */
  nonce?: string | null;
  /** `null` sends none. If absent, the verifier of `pkce`. */
  verifier?: string | null;
  clientAuth?: ClientAuth;
  params?: Record<string, string>;
  as?: Arrival;
  browser?: Browser;
}

/** Stops before the redemption, for a client whose server has the secret. */
export async function requestCode(
  client: Client,
  options: Pick<AttemptOptions, "pkce" | "params" | "as" | "browser"> = {},
): Promise<{ outcome: "code"; code: string; asked: Asked[] } | NoCode> {
  const browser = options.browser ?? new Browser();
  const params: Record<string, string> = { ...options.params };
  if (options.pkce) {
    params.code_challenge = options.pkce.challenge;
    params.code_challenge_method = options.pkce.method;
  }

  const authorization = await requestAuthorization(browser, client, params);
  const arrival = options.as ?? DEMO_ARRIVAL;
  const landing = await follow(browser, authorization, client);
  if (landing.at === "the application") {
    // Usually a refusal. But if `options.browser` already has a session and the
    // grant is remembered, this is a code, and the outcome is
    // `redirected-without-error`.
    return refusedAtAuthorization(landing.location);
  }

  const { page } = landing;
  if (!question(page, arrival)) {
    // The Broker refuses some requests on a page of its own, with no redirect.
    return {
      outcome: "refused-at-authorization",
      error: /error=([a-z_]+)/.exec(page.html)?.[1] ?? null,
    };
  }

  const dialogue = await completeDialogue(browser, page, client, arrival);
  if (dialogue.outcome === "stuck") {
    return { outcome: "refused-in-the-browser", complaint: dialogue.complaint };
  }
  const code = new URL(dialogue.location).searchParams.get("code");
  if (!code) return refusedAtAuthorization(dialogue.location);
  return { outcome: "code", code, asked: dialogue.asked };
}

export async function attempt(
  client: Client,
  options: AttemptOptions = {},
): Promise<Attempt> {
  const nonce =
    options.nonce === undefined ? base64url(randomBytes(16)) : options.nonce;
  const authorized = await requestCode(client, {
    ...options,
    params: { ...(nonce === null ? {} : { nonce }), ...options.params },
  });
  if (authorized.outcome !== "code") return authorized;
  const { code, asked } = authorized;

  const verifier =
    options.verifier === undefined ? options.pkce?.verifier : options.verifier;
  const tokens = await redeemCode(
    client,
    { code, ...(verifier ? { code_verifier: verifier } : {}) },
    options.clientAuth,
  );
  if (!tokens.body.id_token) {
    return {
      outcome: "refused-at-token",
      status: tokens.status,
      error: tokens.body.error ?? null,
    };
  }
  const claims = await verifyIdToken(tokens.body.id_token, client);
  if (nonce !== null && claims.nonce !== nonce) {
    // Not a refusal by the Broker: the client makes this comparison
    // (`docs/broker/clients.md`, "Code flow only, for every client").
    throw new Error(
      `The id_token carries nonce ${JSON.stringify(claims.nonce)}, not the ` +
        `${JSON.stringify(nonce)} this request sent.`,
    );
  }
  return {
    outcome: "authenticated",
    claims,
    idToken: tokens.body.id_token,
    accessToken: tokens.body.access_token ?? "",
    refreshToken: tokens.body.refresh_token ?? "",
    asked,
  };
}

/** An implicit response has its tokens, or its error, in the fragment. */
function refusedAtAuthorization(location: string): NoCode {
  const url = new URL(location);
  const fragment = new URLSearchParams(url.hash.replace(/^#/, ""));
  const error = url.searchParams.get("error") ?? fragment.get("error");
  if (error) return { outcome: "refused-at-authorization", error };
  if (fragment.has("access_token") || fragment.has("id_token")) {
    return { outcome: "token-in-fragment", location };
  }
  return { outcome: "redirected-without-error", location };
}

export async function authenticate(
  client: Client,
  options: AttemptOptions = {},
): Promise<{
  claims: Record<string, unknown>;
  idToken: string;
  accessToken: string;
  refreshToken: string;
  asked: Asked[];
}> {
  const result = await attempt(client, {
    pkce: createPkce("S256"),
    ...options,
  });
  if (result.outcome !== "authenticated") {
    throw new Error(
      `The Broker refused a flow that should have worked: ${JSON.stringify(result)}`,
    );
  }
  return {
    claims: result.claims,
    idToken: result.idToken,
    accessToken: result.accessToken,
    refreshToken: result.refreshToken,
    asked: result.asked,
  };
}

export async function everyPlace(
  client: Client,
  options: AttemptOptions = {},
): Promise<{
  idToken: Record<string, unknown>;
  places: Array<[string, Record<string, unknown>]>;
}> {
  const { claims, accessToken } = await authenticate(client, options);
  const places: Array<[string, Record<string, unknown>]> = [
    ["the ID token", claims],
    ["the access token", await verifyAccessToken(accessToken, client)],
    ["the userinfo response", (await userinfo(accessToken)).body],
  ];
  if (client.secret) {
    places.push([
      "the introspection response",
      (await introspect(client, accessToken)).body,
    ]);
  }
  return { idToken: claims, places };
}
