/**
 * The Mock Identity Source as the tests know it. The aliases and Identities
 * come from `mock.json`, and the name and trust of each source from the realm:
 * `../mock-identity-source/README.md`, "What each source is".
 */

import { createRemoteJWKSet, jwtVerify } from "jose";
import {
  type Discovery,
  ISSUER as BROKER_ISSUER,
  configured,
} from "./broker.ts";
import type { Client } from "./clients.ts";
import { Browser, createPkce, follow, formsOn } from "./brokered-app.ts";
import declaration from "../mock-identity-source/mock.json" with { type: "json" };
import {
  NEWCOMERS,
  aNewcomerUnder,
  aRelocatingNewcomer,
} from "../mock-identity-source/newcomers.ts";
import {
  GITHUB_NEWCOMERS,
  aGitHubNewcomerUnder,
} from "../mock-identity-source/github.ts";
import { declaredSource } from "./realm.ts";

export const MOCK_IDENTITY_SOURCES = [
  ...declaration.sources,
  declaration.github.source,
].map((alias) => ({
  alias,
  ...declaredSource(alias),
}));

/** The name a Person reads for `alias`. Throws at import when the realm's
 *  `trustEmail` for it is not `affirming`, so a flipped flag fails here. */
function sourceNamed(alias: string, affirming: boolean): string {
  const source = declaredSource(alias);
  if (source.affirmsAddresses !== affirming) {
    throw new Error(
      `The realm says ${alias} ` +
        `${source.affirmsAddresses ? "affirms" : "does not affirm"} addresses, ` +
        `and this case asked for one that ${affirming ? "does" : "does not"}.`,
    );
  }
  return source.name;
}

export const AFFIRMING_SOURCE_A = sourceNamed(
  "mock-identity-source-affirming-a",
  true,
);
export const AFFIRMING_SOURCE_B = sourceNamed(
  "mock-identity-source-affirming-b",
  true,
);

/** Throws unless the realm asks `alias` for `profile`. Without names in the ID
 *  token, `advisory-split-named` passes as a copy of `advisory-split`. */
function sourceAskingForNames(alias: string): string {
  const name = sourceNamed(alias, true);
  const { asksFor } = declaredSource(alias);
  if (!asksFor.includes("profile")) {
    throw new Error(
      `This case wants the source the Broker asks for names. The realm ` +
        `asks ${alias} for ${asksFor}, which brings no names.`,
    );
  }
  return name;
}

export const AFFIRMING_SOURCE_ASKING_FOR_NAMES = sourceAskingForNames(
  "mock-identity-source-affirming-named",
);

/** Throws unless the realm trusts `alias` and does not ask it for `email`. Why
 *  both: `../docs/broker/identity-sources.md`, "The Mock Identity Source". */
function sourceAskedForNoAddress(alias: string): string {
  const name = sourceNamed(alias, true);
  const { asksFor } = declaredSource(alias);
  if (asksFor.includes("email")) {
    throw new Error(
      `This case wants the source the Broker asks for no address. The realm ` +
        `asks ${alias} for ${asksFor}, which brings one.`,
    );
  }
  return name;
}

export const AFFIRMING_SOURCE_SENDING_NO_ADDRESS = sourceAskedForNoAddress(
  "mock-identity-source-sending-no-address",
);

export const SCOPE_ASKING_FOR_NAMES = declaredSource(
  "mock-identity-source-affirming-named",
).asksFor;

export const SOURCE_AFFIRMING_NOTHING = sourceNamed(
  "mock-identity-source",
  false,
);

export const GITHUB_SOURCE = sourceNamed(declaration.github.source, true);

export type GitHubIdentity = keyof typeof declaration.github.identities;

export const arrivingThroughGitHub = (identity: GitHubIdentity) => ({
  as: {
    through: GITHUB_SOURCE,
    username: identity,
    password: declaration.github.identities[identity].password,
  },
  pkce: createPkce("S256"),
});

/** `gives` is the address it types if the Broker asks for one. */
export function aGitHubNewcomer(
  shape: keyof typeof GITHUB_NEWCOMERS,
  at?: string,
) {
  const { address, ...credentials } = aGitHubNewcomerUnder(
    GITHUB_NEWCOMERS[shape],
    at,
  );
  return {
    address,
    arriving: (gives?: string) => ({
      as: {
        through: GITHUB_SOURCE,
        ...credentials,
        ...(gives === undefined ? {} : { address: gives }),
      },
      pkce: createPkce("S256"),
    }),
  };
}

export const primaryAddressOf = (identity: GitHubIdentity): string => {
  const primary = declaration.github.identities[identity].emails.find(
    (entry) => entry.primary,
  );
  if (!primary) throw new Error(`${identity} declares no primary address.`);
  return primary.email;
};

export const MOCK_IDENTITY_SOURCE = {
  name: SOURCE_AFFIRMING_NOTHING,
  issuer: configured("MOCK_IDENTITY_SOURCE_ISSUER"),
} as const;

export const MOCK_IDENTITIES = declaration.identities;

export type MockIdentity = keyof typeof MOCK_IDENTITIES;

export const arriving = (through: string, identity: MockIdentity) => ({
  as: {
    through,
    username: identity,
    password: MOCK_IDENTITIES[identity].password,
  },
  pkce: createPkce("S256"),
});

/** The address in the ID token. `mock-split` gives another one in userinfo,
 *  so a case about it names the address it means. */
export const addressOf = (identity: MockIdentity): string =>
  MOCK_IDENTITIES[identity].idToken.email;

/** An unverified newcomer, who gives `address` if the Broker asks for one. */
export const aNewcomerArriving = (through: string, address: string) => ({
  as: { through, ...aNewcomerUnder(NEWCOMERS.unverified), address },
  pkce: createPkce("S256"),
});

export function aNewcomerWhoseAddressIsAffirmed() {
  const { address, ...credentials } = aNewcomerUnder(NEWCOMERS.verified);
  return {
    address,
    through: (source: string) => ({
      as: { through: source, ...credentials },
      pkce: createPkce("S256"),
    }),
  };
}

/**
 * The `affirmedButNoAddress` newcomer of `../mock-identity-source/README.md`.
 * A function because a case arrives twice as the same Identity: once to type
 * an address, and once to see which Person it reaches.
 */
export function aNewcomerWhoseAffirmedAddressIsUnusable() {
  const { username, password } = aNewcomerUnder(NEWCOMERS.affirmedButNoAddress);
  return (arrival: {
    through: string;
    typesOnReview?: string;
    /** Given if the Broker asks for an address of its own: another page. */
    address?: string;
  }) => ({
    as: { username, password, ...arrival },
    pkce: createPkce("S256"),
  });
}

/**
 * A newcomer through the source that the Broker asks for no address. Its shape
 * is `verified`, the most a source can affirm, and none of its claims leave the
 * source, so a case cannot pass on a claim. A function for the reason above.
 */
export function aNewcomerWhoseSourceSendsNoAddress() {
  const { username, password } = aNewcomerUnder(NEWCOMERS.verified);
  return (arrival: {
    through: string;
    typesOnReview?: string;
    /** Given if the Broker asks for an address of its own: another page. */
    address?: string;
  }) => ({
    as: { username, password, ...arrival },
    pkce: createPkce("S256"),
  });
}

/** The `relocating` newcomer: the same `sub`, at another address for each `as`. */
export function aRelocatingIdentity() {
  const { subject, password, username, address } = aRelocatingNewcomer();
  return {
    subject,
    address,
    credentials: (as: string) => ({ username: username(as), password }),
    through: (source: string, as: string) => ({
      as: { through: source, username: username(as), password },
      pkce: createPkce("S256"),
    }),
  };
}

/** The source accepts only the callbacks it registered for the Broker, so
 *  this is Keycloak's path for `mock-identity-source`. */
const THE_BROKER_AS_CLIENT: Client = {
  id: declaration.client.id,
  name: "the Broker",
  secret: declaration.client.secret,
  redirectUri: `${BROKER_ISSUER}/broker/mock-identity-source/endpoint`,
};

export interface MockAnswer {
  idToken: Record<string, unknown>;
  userinfo: Record<string, unknown>;
}

type SourceDiscovery = Pick<
  Discovery,
  "authorization_endpoint" | "token_endpoint" | "jwks_uri" | "userinfo_endpoint"
>;

/**
 * Signs in at the source as the Broker would, and redeems the code itself, so
 * the Broker never sees this sign-in. Only here can a case read the source's
 * own claims: through the Broker, it reads the Broker's.
 */
export async function signInAtMock(
  identity: MockIdentity | { username: string; password: string },
  /** Pass `SCOPE_ASKING_FOR_NAMES` for the source that asks for names. */
  scope = declaredSource("mock-identity-source").asksFor,
): Promise<MockAnswer> {
  const discovery = (await (
    await fetch(
      `${MOCK_IDENTITY_SOURCE.issuer}/.well-known/openid-configuration`,
    )
  ).json()) as SourceDiscovery;
  const client = THE_BROKER_AS_CLIENT;
  const browser = new Browser();
  const pkce = createPkce();

  const query = new URLSearchParams({
    client_id: client.id,
    redirect_uri: client.redirectUri,
    response_type: "code",
    scope,
    state: "mock",
    nonce: "mock",
    code_challenge: pkce.challenge,
    code_challenge_method: pkce.method,
  });
  const shown = await follow(
    browser,
    await browser.get(
      `${discovery.authorization_endpoint}?${query.toString()}`,
    ),
    client,
  );
  if (shown.at !== "a page")
    throw new Error("The source showed no sign-in page.");
  const [signIn] = formsOn(shown.page);
  if (!signIn) throw new Error("The source's sign-in page carries no form.");

  const credentials =
    typeof identity === "string"
      ? { username: identity, password: MOCK_IDENTITIES[identity].password }
      : identity;
  const back = await follow(
    browser,
    await browser.postForm(signIn.action, credentials),
    client,
  );
  const code =
    back.at === "the application"
      ? new URL(back.location).searchParams.get("code")
      : null;
  if (!code)
    throw new Error(`The source issued no code for ${credentials.username}.`);

  const tokens = (await (
    await fetch(discovery.token_endpoint, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code,
        redirect_uri: client.redirectUri,
        client_id: client.id,
        client_secret: client.secret ?? "",
        code_verifier: pkce.verifier,
      }).toString(),
    })
  ).json()) as Record<string, string>;
  const { payload } = await jwtVerify(
    tokens.id_token ?? "",
    createRemoteJWKSet(new URL(discovery.jwks_uri)),
    { issuer: MOCK_IDENTITY_SOURCE.issuer, audience: client.id },
  );
  const userinfo = (await (
    await fetch(discovery.userinfo_endpoint, {
      headers: { authorization: `Bearer ${tokens.access_token ?? ""}` },
    })
  ).json()) as Record<string, unknown>;
  return { idToken: payload, userinfo };
}
