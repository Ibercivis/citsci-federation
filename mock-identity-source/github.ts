import { createHash, randomUUID } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import declaration from "./mock.json" with { type: "json" };
import { refuseOverlappingPrefixes } from "./newcomers.ts";

interface GitHubIdentity {
  password: string;
  id: number;
  /** The public profile address. `null` makes Keycloak's provider read the
   *  list to find the primary. */
  email: string | null;
  emails:
    | ReadonlyArray<{ email: string; primary: boolean; verified: boolean }>
    | "unreadable";
}

const IDENTITIES: Record<string, GitHubIdentity> =
  declaration.github.identities;

export type GitHubNewcomerShape =
  (typeof declaration.github.newcomers)[keyof typeof declaration.github.newcomers];

// The four shapes, and why two of them put the address on `/user`:
// `README.md`, "The GitHub imitation".
export const GITHUB_NEWCOMERS = declaration.github.newcomers;

// Apart from the OpenID shapes: a GitHub login never reaches their handler.
refuseOverlappingPrefixes(Object.values(GITHUB_NEWCOMERS));

/** The `id` is derived from the login, so the same login is the same Identity
 *  on every sign-in. */
function newcomerNamed(login: string): GitHubIdentity | undefined {
  const shape = Object.values(GITHUB_NEWCOMERS).find((candidate) =>
    login.startsWith(candidate.usernamePrefix),
  );
  if (!shape) return undefined;
  const local = login.slice(shape.usernamePrefix.length);
  const address = `${local}@mock.test`;
  const listed =
    shape.list === "without-the-address"
      ? `elsewhere-${local}@mock.test`
      : address;
  return {
    password: shape.password,
    id: Number.parseInt(
      createHash("sha256").update(login).digest("hex").slice(0, 12),
      16,
    ),
    email: shape.publicEmail ? address : null,
    emails:
      shape.list === "unreadable"
        ? "unreadable"
        : [{ email: listed, primary: true, verified: shape.verified }],
  };
}

const identityNamed = (login: string): GitHubIdentity | undefined =>
  IDENTITIES[login] ?? newcomerNamed(login);

export function aGitHubNewcomerUnder(
  shape: GitHubNewcomerShape,
  at?: string,
): {
  username: string;
  password: string;
  address: string;
} {
  const local =
    at === undefined ? randomUUID() : at.replace(/@mock\.test$/, "");
  if (at !== undefined && `${local}@mock.test` !== at) {
    throw new Error(
      `A GitHub newcomer can only be minted at mock.test, not ${at}.`,
    );
  }
  return {
    username: `${shape.usernamePrefix}${local}`,
    password: shape.password,
    address: `${local}@mock.test`,
  };
}

export const GITHUB_PREFIX = "/github";

interface Options {
  brokerCallback: string;
  signInPage: (
    action: string,
    complaint: string,
    carried: Record<string, string>,
  ) => string;
  formBody: (req: IncomingMessage) => Promise<URLSearchParams>;
}

const AUTHORIZE = `${GITHUB_PREFIX}/login/oauth/authorize`;

const send = (
  res: ServerResponse,
  status: number,
  body: unknown,
  type = "application/json",
): void => {
  res.writeHead(status, { "content-type": type });
  res.end(type === "application/json" ? JSON.stringify(body) : String(body));
};

function clientOf(req: IncomingMessage, form: URLSearchParams) {
  const basic = /^Basic (.+)$/i.exec(req.headers.authorization ?? "")?.[1];
  if (basic) {
    const [id = "", secret = ""] = Buffer.from(basic, "base64")
      .toString()
      .split(":");
    return { id: decodeURIComponent(id), secret: decodeURIComponent(secret) };
  }
  return {
    id: form.get("client_id") ?? "",
    secret: form.get("client_secret") ?? "",
  };
}

export function gitHubImitation({
  brokerCallback,
  signInPage,
  formBody,
}: Options) {
  const codes = new Map<string, string>();
  const tokens = new Map<string, string>();

  // GitHub accepts the access token after `Bearer` or after `token`.
  const loginOf = (req: IncomingMessage): string | undefined => {
    const header = req.headers.authorization ?? "";
    const token = /^(?:Bearer|token) (.+)$/i.exec(header)?.[1] ?? "";
    return tokens.get(token);
  };

  return async (
    req: IncomingMessage,
    res: ServerResponse,
    url: URL,
  ): Promise<void> => {
    const path = url.pathname;

    if (path === AUTHORIZE && req.method === "GET") {
      const redirectUri = url.searchParams.get("redirect_uri") ?? "";
      if (
        url.searchParams.get("client_id") !== declaration.client.id ||
        redirectUri !== brokerCallback
      ) {
        send(res, 400, "Unknown client or redirect_uri.", "text/plain");
        return;
      }
      const carried = {
        redirect_uri: redirectUri,
        state: url.searchParams.get("state") ?? "",
      };
      send(
        res,
        200,
        signInPage(AUTHORIZE, "", carried),
        "text/html; charset=utf-8",
      );
      return;
    }

    if (path === AUTHORIZE && req.method === "POST") {
      const form = await formBody(req);
      const login = form.get("username") ?? "";
      const carried = {
        redirect_uri: form.get("redirect_uri") ?? "",
        state: form.get("state") ?? "",
      };
      if (
        carried.redirect_uri !== brokerCallback ||
        identityNamed(login)?.password !== form.get("password")
      ) {
        const complaint =
          "No mock GitHub Identity with that username and password.";
        send(
          res,
          401,
          signInPage(AUTHORIZE, complaint, carried),
          "text/html; charset=utf-8",
        );
        return;
      }
      const code = randomUUID();
      codes.set(code, login);
      const back = new URL(carried.redirect_uri);
      back.searchParams.set("code", code);
      back.searchParams.set("state", carried.state);
      res.writeHead(302, { location: back.toString() });
      res.end();
      return;
    }

    if (
      path === `${GITHUB_PREFIX}/login/oauth/access_token` &&
      req.method === "POST"
    ) {
      const form = await formBody(req);
      const client = clientOf(req, form);
      const login = codes.get(form.get("code") ?? "");
      codes.delete(form.get("code") ?? "");
      if (
        client.id !== declaration.client.id ||
        client.secret !== declaration.client.secret ||
        login === undefined
      ) {
        send(res, 400, { error: "bad_verification_code" });
        return;
      }
      const token = randomUUID();
      tokens.set(token, login);
      send(res, 200, {
        access_token: token,
        token_type: "bearer",
        scope: "user:email",
      });
      return;
    }

    const login = loginOf(req);
    const identity = login === undefined ? undefined : identityNamed(login);
    if (path === `${GITHUB_PREFIX}/api/user` && identity) {
      send(res, 200, {
        id: identity.id,
        login,
        name: null,
        email: identity.email,
      });
      return;
    }
    if (path === `${GITHUB_PREFIX}/api/user/emails` && identity) {
      if (identity.emails === "unreadable") {
        send(res, 404, { message: "Not Found" });
        return;
      }
      send(res, 200, identity.emails);
      return;
    }
    send(res, 401, { message: "Requires authentication" });
  };
}
