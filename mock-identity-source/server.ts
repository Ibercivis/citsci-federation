/**
 * The Mock Identity Source. What it declares: `README.md`. How the Broker
 * registers it: `../docs/broker/identity-sources.md`, "The Mock Identity
 * Source". Every key and secret here is a development constant, because it
 * vouches for nobody.
 */

import { type webcrypto, createECDH, createHash } from "node:crypto";
import { type IncomingMessage, createServer } from "node:http";
import { type KoaContextWithOIDC, Provider } from "oidc-provider";
import declaration from "./mock.json" with { type: "json" };
import { type DeclaredIdentity, newcomerNamed } from "./newcomers.ts";
import { GITHUB_PREFIX, gitHubImitation } from "./github.ts";

const IDENTITIES: Record<string, DeclaredIdentity> = declaration.identities;

const identityNamed = (username: string): DeclaredIdentity | undefined =>
  IDENTITIES[username] ?? newcomerNamed(username);

/**
 * The username each `sub` last signed in with, for the relocating newcomer.
 * `oidc-provider` makes the account id the `sub` and lets nothing override it,
 * so the claims can only be found from the `sub`. This map is safe in memory
 * only while the provider's sessions are in memory too: a restart drops both.
 */
const lastSignedInAs = new Map<string, string>();

const CLAIMS = {
  openid: ["sub"],
  email: ["email", "email_verified"],
  profile: ["name", "preferred_username"],
};

function required(name: string): string {
  const value = process.env[name];
  if (!value)
    throw new Error(`${name} is not set; compose.yaml passes it from .env.`);
  return value;
}

const ISSUER = required("MOCK_IDENTITY_SOURCE_ISSUER");
const brokerCallbackFor = (alias: string): string =>
  `${required("BROKER_ISSUER")}/broker/${alias}/endpoint`;

// The GitHub imitation's alias is not in `sources`: `github.ts` checks its
// own callback.
const BROKER_CALLBACKS = declaration.sources.map(brokerCallbackFor);

/**
 * Derived from a fixed seed, so the key is the same on every start and no
 * private key is committed. Do not generate a key at start-up: the Broker
 * caches a source's keys and does not fetch them again for a while, so after a
 * restart every sign-in fails, with an error that names no key.
 */
function derivedSigningKey(seed: string): webcrypto.JsonWebKey {
  const d = createHash("sha256").update(seed).digest();
  const ecdh = createECDH("prime256v1");
  ecdh.setPrivateKey(d);
  // An uncompressed point: one marker byte, then x, then y.
  const point = ecdh.getPublicKey();
  return {
    kty: "EC",
    crv: "P-256",
    d: d.toString("base64url"),
    x: point.subarray(1, 33).toString("base64url"),
    y: point.subarray(33).toString("base64url"),
  };
}

const signingKey = derivedSigningKey(
  "mock-identity-source-development-signing-key",
);

const provider = new Provider(ISSUER, {
  clients: [
    {
      client_id: declaration.client.id,
      client_secret: declaration.client.secret,
      redirect_uris: BROKER_CALLBACKS,
      token_endpoint_auth_method: "client_secret_post",
      id_token_signed_response_alg: "ES256",
    },
  ],
  jwks: { keys: [{ ...signingKey, alg: "ES256", use: "sig" }] },
  cookies: { keys: ["mock-identity-source-development-cookie-key"] },
  claims: CLAIMS,
  // When it also issues an access token, `oidc-provider` puts only `sub` in
  // the ID token by default. Off, so the ID token carries its declared claims.
  conformIdTokenClaims: false,
  findAccount: (_ctx, sub) => {
    const identity = identityNamed(lastSignedInAs.get(sub) ?? sub);
    if (!identity) return undefined;
    return {
      accountId: sub,
      claims: (use) => ({
        sub,
        ...(use === "id_token" ? identity.idToken : identity.userinfo),
      }),
    };
  },
  // No consent page: the only client is the Broker.
  loadExistingGrant: async (ctx: KoaContextWithOIDC) => {
    const accountId = ctx.oidc.session?.accountId;
    const clientId = ctx.oidc.client?.clientId;
    if (!accountId || !clientId) return undefined;
    const grant = new ctx.oidc.provider.Grant({ accountId, clientId });
    grant.addOIDCScope(Object.keys(CLAIMS).join(" "));
    await grant.save();
    return grant;
  },
  interactions: {
    url: (_ctx, interaction) => `/interaction/${interaction.uid}`,
  },
  features: { devInteractions: { enabled: false } },
});

const escapeHtml = (value: string): string =>
  value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Not the name of one source: this page answers for all of them. */
const OWN_NAME = "Mock Identity Source (not for launch)";

const signInPage = (
  action: string,
  complaint = "",
  carried: Record<string, string> = {},
): string => `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>${escapeHtml(OWN_NAME)}</title></head>
<body>
<h1>${escapeHtml(OWN_NAME)}</h1>
<p>A test Identity Source. It vouches for nobody.</p>
${complaint ? `<p role="alert">${escapeHtml(complaint)}</p>` : ""}
<form method="post" action="${escapeHtml(action)}">
${Object.entries(carried)
  .map(
    ([name, value]) =>
      `<input type="hidden" name="${escapeHtml(name)}" value="${escapeHtml(value)}">`,
  )
  .join("\n")}
<label>Username <input type="text" name="username"></label>
<label>Password <input type="password" name="password"></label>
<button type="submit" name="login">Sign in</button>
</form>
</body>
</html>`;

async function formBody(req: IncomingMessage): Promise<URLSearchParams> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  return new URLSearchParams(Buffer.concat(chunks).toString());
}

const handleProtocol = provider.callback();

const handleGitHub = gitHubImitation({
  brokerCallback: brokerCallbackFor(declaration.github.source),
  signInPage,
  formBody,
});

const server = createServer((req, res) => {
  const url = new URL(req.url ?? "/", ISSUER);
  const { pathname } = url;
  if (pathname.startsWith(`${GITHUB_PREFIX}/`)) {
    handleGitHub(req, res, url).catch((error: unknown) => {
      console.error(error);
      if (!res.headersSent)
        res.writeHead(500, { "content-type": "text/plain" });
      res.end("the GitHub imitation failed");
    });
    return;
  }
  const interaction = /^\/interaction\/([^/]+)$/.exec(pathname);
  if (!interaction) {
    void handleProtocol(req, res);
    return;
  }

  const answer = async (): Promise<void> => {
    const { uid } = await provider.interactionDetails(req, res);
    if (req.method !== "POST") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end(signInPage(`/interaction/${uid}`));
      return;
    }
    const form = await formBody(req);
    const username = form.get("username") ?? "";
    const identity = identityNamed(username);
    if (identity?.password !== form.get("password")) {
      res.writeHead(401, { "content-type": "text/html; charset=utf-8" });
      res.end(
        signInPage(
          `/interaction/${uid}`,
          "No mock Identity with that username and password.",
        ),
      );
      return;
    }
    const sub = identity.subject ?? username;
    lastSignedInAs.set(sub, username);
    await provider.interactionFinished(req, res, {
      login: { accountId: sub },
    });
  };

  answer().catch((error: unknown) => {
    console.error(error);
    if (!res.headersSent) res.writeHead(400, { "content-type": "text/plain" });
    res.end(error instanceof Error ? error.message : "interaction failed");
  });
});

server.listen(Number(new URL(ISSUER).port || 80), () => {
  console.log(`Mock Identity Source answering as ${ISSUER}`);
});
