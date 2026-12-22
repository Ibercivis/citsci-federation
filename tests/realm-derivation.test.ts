import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, it, onTestFinished } from "vitest";
import { type Realm, derive, readDeclaration } from "../broker/realm/derive.ts";
import { renderFlowTree } from "../broker/realm/flows.ts";
import { readTexts } from "../broker/realm/texts.ts";

/**
 * The step that turns the Broker's declaration into the one realm Keycloak
 * imports. It runs inside the image build, so these cases are the only place
 * it is exercised without building one.
 */

const ISSUER = "http://mock-identity-source.localhost:8090";

const PROFILE = { attributes: [{ name: "email" }] };

const TEXTS = { en: { signInTermsAccept: "Accept the terms" } };

const BASE = {
  realm: "citsci",
  clients: [{ clientId: "brokered-app-public" }],
  identityProviders: [],
};

const TESTING = {
  clients: [{ clientId: "misconfigured-client" }],
  users: [{ username: "demo" }],
};

const declaration = (testing: Realm = TESTING) => ({
  base: BASE,
  testing,
  userProfile: PROFILE,
  texts: TEXTS,
});

describe("deriving the realm Keycloak imports", () => {
  it("builds the base alone in production, with the user profile as its components entry and the texts as its localizationTexts", () => {
    expect(derive("production", declaration())).toEqual({
      realm: "citsci",
      clients: [{ clientId: "brokered-app-public" }],
      identityProviders: [],
      localizationTexts: { en: { signInTermsAccept: "Accept the terms" } },
      components: {
        "org.keycloak.userprofile.UserProfileProvider": [
          {
            providerId: "declarative-user-profile",
            subComponents: {},
            config: {
              "kc.user.profile.config": ['{"attributes":[{"name":"email"}]}'],
            },
          },
        ],
      },
    });
  });

  it("appends the testing layer's entries to the base's in testing", () => {
    const realm = derive("testing", declaration(), ISSUER);

    expect(realm["clients"]).toEqual([
      { clientId: "brokered-app-public" },
      { clientId: "misconfigured-client" },
    ]);
    expect(realm["users"]).toEqual([{ username: "demo" }]);
    expect(realm["identityProviders"]).toEqual([]);
  });

  it("builds the same realm in demo as in production, without the Mock Identity Source's issuer", () => {
    expect(derive("demo", declaration(), "")).toEqual(
      derive("production", declaration()),
    );
  });

  it("refuses a mode it does not know, rather than building the base alone", () => {
    expect(() => derive("testng", declaration())).toThrow(
      'Unknown BROKER_MODE "testng": it is "testing", "production" or "demo".',
    );
  });

  it("refuses a testing layer that re-declares an entry the base declares", () => {
    const redeclaring = {
      clients: [{ clientId: "brokered-app-public", implicitFlowEnabled: true }],
    };

    expect(() => derive("testing", declaration(redeclaring), ISSUER)).toThrow(
      'The testing layer re-declares clients "brokered-app-public", which the base declares. A layer only adds.',
    );
  });

  it("refuses a testing layer that re-declares an entry known only by its name", () => {
    const base = { ...BASE, clientScopes: [{ name: "voperson_id" }] };
    const redeclaring = { clientScopes: [{ name: "voperson_id" }] };

    expect(() =>
      derive(
        "testing",
        {
          base,
          testing: redeclaring,
          userProfile: PROFILE,
          texts: TEXTS,
        },
        ISSUER,
      ),
    ).toThrow(
      'The testing layer re-declares clientScopes "voperson_id", which the base declares. A layer only adds.',
    );
  });

  it("writes the Mock Identity Source's issuer into the testing layer's endpoints", () => {
    const withMock = {
      identityProviders: [
        {
          alias: "mock-identity-source",
          config: {
            issuer: "${MOCK_IDENTITY_SOURCE_ISSUER}",
            tokenUrl: "${MOCK_IDENTITY_SOURCE_ISSUER}/token",
          },
        },
      ],
    };

    expect(
      derive("testing", declaration(withMock), ISSUER)["identityProviders"],
    ).toEqual([
      {
        alias: "mock-identity-source",
        config: { issuer: ISSUER, tokenUrl: `${ISSUER}/token` },
      },
    ]);
  });

  it("refuses a testing build without the Mock Identity Source's issuer", () => {
    expect(() => derive("testing", declaration(), "")).toThrow(
      "No MOCK_IDENTITY_SOURCE_ISSUER: the testing layer's Mock Identity Sources are reached at it. Declare it in .env.",
    );
  });

  it("builds production without the Mock Identity Source's issuer", () => {
    expect(() => derive("production", declaration(), "")).not.toThrow();
  });

  it("refuses a base that declares components, which the user profile would overwrite", () => {
    const base = {
      ...BASE,
      components: { "org.keycloak.keys.KeyProvider": [] },
    };

    expect(() =>
      derive("production", {
        base,
        testing: TESTING,
        userProfile: PROFILE,
        texts: TEXTS,
      }),
    ).toThrow(
      'The base declares "components", which derive.ts builds from user-profile.json. Declare a component by changing derive.ts.',
    );
  });

  it("refuses a base that declares localizationTexts, which the text files would overwrite", () => {
    const base = { ...BASE, localizationTexts: { en: {} } };

    expect(() =>
      derive("production", {
        base,
        testing: TESTING,
        userProfile: PROFILE,
        texts: TEXTS,
      }),
    ).toThrow(
      'The base declares "localizationTexts", which derive.ts builds from the files in texts/. Declare a text by adding texts/<locale>/<key>.txt, or .html for HTML.',
    );
  });

  it("refuses a testing layer that declares one entry twice", () => {
    const twice = { users: [{ username: "demo" }, { username: "demo" }] };

    expect(() => derive("testing", declaration(twice), ISSUER)).toThrow(
      'The testing layer declares users "demo" twice. An entry is declared once.',
    );
  });

  it("refuses a testing layer that sets a value rather than adding entries", () => {
    expect(() =>
      derive("testing", declaration({ loginWithEmailAllowed: false }), ISSUER),
    ).toThrow(
      'The testing layer sets "loginWithEmailAllowed", which is not a list of entries. A layer only adds.',
    );
  });
});

/** A folder of text files, by path under it, deleted when the case ends. */
function textFiles(files: Record<string, string>): string {
  const folder = mkdtempSync(join(tmpdir(), "realm-texts-"));
  onTestFinished(() => rmSync(folder, { recursive: true, force: true }));
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(folder, path)), { recursive: true });
    writeFileSync(join(folder, path), content);
  }
  return folder;
}

describe("reading the realm's texts from their files", () => {
  it("gives each file's content under its locale and its key, dots included", () => {
    const folder = textFiles({
      "en/passwordResetBodyHtml.html": '<a href="{0}">Set my password</a>\n',
      "en/preheader.password-reset.txt": "Use this link.\n",
      "es/preheader.password-reset.txt": "Usa este enlace.\n",
    });

    expect(readTexts(folder)).toEqual({
      en: {
        passwordResetBodyHtml: '<a href="{0}">Set my password</a>',
        "preheader.password-reset": "Use this link.",
      },
      es: { "preheader.password-reset": "Usa este enlace." },
    });
  });

  it("removes the last newline alone, since a mail shows the others", () => {
    const folder = textFiles({ "en/passwordResetBody.txt": "One\n\nTwo\n\n" });

    expect(readTexts(folder)).toEqual({
      en: { passwordResetBody: "One\n\nTwo\n" },
    });
  });

  it("skips a hidden file, such as the .DS_Store macOS leaves", () => {
    const folder = textFiles({
      ".DS_Store": "",
      "en/.DS_Store": "",
      "en/signInTermsAccept.txt": "Accept the terms\n",
    });

    expect(readTexts(folder)).toEqual({
      en: { signInTermsAccept: "Accept the terms" },
    });
  });

  it("refuses a file that is neither .txt nor .html, rather than leaving its text out", () => {
    const folder = textFiles({ "en/signInTermsAccept.md": "Accept\n" });

    expect(() => readTexts(folder)).toThrow(
      'texts/en/signInTermsAccept.md is not a text: a text is "<key>.txt", or "<key>.html" for HTML.',
    );
  });

  it("refuses two files for one key, where one would replace the other", () => {
    const folder = textFiles({
      "en/signInTermsText.html": "<p>Terms</p>\n",
      "en/signInTermsText.txt": "Terms\n",
    });

    expect(() => readTexts(folder)).toThrow(
      'texts/en/ has two files for "signInTermsText". A text has one file.',
    );
  });
});

/** A base declaring one Brokered App, which is the one thing the cases below
 *  vary. */
const declaringBrokeredApp = (entry: unknown) => ({
  base: { ...BASE, brokeredApps: [entry] },
  testing: TESTING,
  userProfile: PROFILE,
  texts: TEXTS,
});

const LOSTATNIGHT = {
  prefix: "LOSTATNIGHT",
  name: "LostAtNight",
  description: "An application of the Brokered Composition.",
  baseUrl: "${LOSTATNIGHT_BASE_URL}",
  redirectUris: [
    "${LOSTATNIGHT_BASE_URL}/accounts/oidc/ibercivis/login/callback/",
  ],
};

/** What a Brokered App's entry is refused for, and what the refusal says. The
 *  message names the field, because the client an accepted entry produces
 *  imports cleanly and says nothing about this file. */
const REFUSED: ReadonlyArray<[string, unknown, string]> = [
  [
    "declares no prefix",
    { ...LOSTATNIGHT, prefix: undefined },
    "has no prefix.",
  ],
  ["declares no name", { ...LOSTATNIGHT, name: "" }, "has no name."],
  [
    "declares no description",
    { ...LOSTATNIGHT, description: undefined },
    "has no description.",
  ],
  [
    "declares no base URL",
    { ...LOSTATNIGHT, baseUrl: undefined },
    "has no baseUrl.",
  ],
  [
    "declares no redirect URI",
    { ...LOSTATNIGHT, redirectUris: [] },
    "has no redirectUris.",
  ],
  [
    "declares an empty back-channel logout URL",
    { ...LOSTATNIGHT, backchannelLogoutUrl: "" },
    "has an empty backchannelLogoutUrl.",
  ],
  [
    "declares a back-channel logout URL that is not a string",
    { ...LOSTATNIGHT, backchannelLogoutUrl: 8080 },
    "has a backchannelLogoutUrl that is not a string.",
  ],
  [
    "declares a logo that is not the name of an SVG or PNG file",
    { ...LOSTATNIGHT, logo: "../base.json" },
    'has a logo, "../base.json", that is not the name of an SVG or PNG file.',
  ],
  [
    "declares a logo that logos/ does not hold",
    { ...LOSTATNIGHT, logo: "missing.svg" },
    'has a logo, "missing.svg", that broker/realm/logos/ does not hold.',
  ],
  [
    "declares a prefix .env cannot value",
    { ...LOSTATNIGHT, prefix: "lostatnight" },
    'has a prefix, "lostatnight", that .env cannot declare a value under.',
  ],
];

describe("a Brokered App's client, assembled from the values that differ", () => {
  it("registers it confidential, consenting, with its own audience and its secret referenced", () => {
    const clients = derive("production", declaringBrokeredApp(LOSTATNIGHT))[
      "clients"
    ] as ReadonlyArray<Record<string, unknown>>;
    const [client] = clients;

    expect(client).toMatchObject({
      clientId: "${LOSTATNIGHT_CLIENT_ID}",
      name: "LostAtNight",
      description: "An application of the Brokered Composition.",
      secret: "${LOSTATNIGHT_CLIENT_SECRET}",
      baseUrl: "${LOSTATNIGHT_BASE_URL}",
      redirectUris: [
        "${LOSTATNIGHT_BASE_URL}/accounts/oidc/ibercivis/login/callback/",
      ],
      publicClient: false,
      consentRequired: true,
      standardFlowEnabled: true,
      implicitFlowEnabled: false,
      attributes: { "pkce.code.challenge.method": "S256" },
    });
    expect(client?.["protocolMappers"]).toContainEqual({
      name: "audience",
      protocol: "openid-connect",
      protocolMapper: "oidc-audience-mapper",
      config: {
        "included.client.audience": "${LOSTATNIGHT_CLIENT_ID}",
        "id.token.claim": "false",
        "access.token.claim": "true",
        "introspection.token.claim": "true",
      },
    });
  });

  it("lets its sign-out return to its base URL alone, and asks for sid in every logout token", () => {
    const [client] = derive("production", declaringBrokeredApp(LOSTATNIGHT))[
      "clients"
    ] as ReadonlyArray<Record<string, unknown>>;

    expect(client?.["frontchannelLogout"]).toBe(false);
    expect(client?.["attributes"]).toEqual({
      "pkce.code.challenge.method": "S256",
      "post.logout.redirect.uris": "${LOSTATNIGHT_BASE_URL}",
      "backchannel.logout.session.required": "true",
    });
  });

  it("writes the back-channel logout URL an entry declares", () => {
    const [client] = derive(
      "production",
      declaringBrokeredApp({
        ...LOSTATNIGHT,
        backchannelLogoutUrl:
          "${LOSTATNIGHT_BASE_URL}/accounts/oidc/backchannel-logout/",
      }),
    )["clients"] as ReadonlyArray<Record<string, unknown>>;

    expect(client?.["attributes"]).toMatchObject({
      "backchannel.logout.url":
        "${LOSTATNIGHT_BASE_URL}/accounts/oidc/backchannel-logout/",
      "backchannel.logout.session.required": "true",
    });
  });

  it("writes the logo an entry declares into logoUri, as a data: URI of the file", () => {
    const [client] = derive(
      "production",
      declaringBrokeredApp({ ...LOSTATNIGHT, logo: "lostatnight.svg" }),
    )["clients"] as ReadonlyArray<Record<string, unknown>>;
    const file = readFileSync(
      join(import.meta.dirname, "../broker/realm/logos/lostatnight.svg"),
    );

    expect(client?.["attributes"]).toMatchObject({
      logoUri: `data:image/svg+xml;base64,${file.toString("base64")}`,
    });
  });

  it("puts it in front of the clients the base declares as blocks, so a layer still cannot re-declare one", () => {
    expect(
      derive("testing", declaringBrokeredApp(LOSTATNIGHT), ISSUER)["clients"],
    ).toMatchObject([
      { clientId: "${LOSTATNIGHT_CLIENT_ID}" },
      { clientId: "brokered-app-public" },
      { clientId: "misconfigured-client" },
    ]);
  });

  it.each(REFUSED)("refuses one that %s", (_what, entry, says) => {
    expect(() => derive("production", declaringBrokeredApp(entry))).toThrow(
      `The Brokered App the base declares at brokeredApps[0] ${says}`,
    );
  });

  it("refuses two sharing a prefix, which would be one client declared twice", () => {
    const base = {
      ...BASE,
      brokeredApps: [LOSTATNIGHT, { ...LOSTATNIGHT, name: "Another" }],
    };

    expect(() =>
      derive("production", {
        base,
        testing: TESTING,
        userProfile: PROFILE,
        texts: TEXTS,
      }),
    ).toThrow(
      'The base declares clients "${LOSTATNIGHT_CLIENT_ID}" twice. An entry is declared once.',
    );
  });

  it("refuses a client the base declares as a block under a Brokered App's client id", () => {
    const base = {
      ...BASE,
      clients: [{ clientId: "${LOSTATNIGHT_CLIENT_ID}" }],
      brokeredApps: [LOSTATNIGHT],
    };

    expect(() =>
      derive("production", {
        base,
        testing: TESTING,
        userProfile: PROFILE,
        texts: TEXTS,
      }),
    ).toThrow(
      'The base declares clients "${LOSTATNIGHT_CLIENT_ID}" twice. An entry is declared once.',
    );
  });

  it("refuses a field holding something other than a list of them", () => {
    const base = { ...BASE, brokeredApps: { prefix: "LOSTATNIGHT" } };

    expect(() =>
      derive("production", {
        base,
        testing: TESTING,
        userProfile: PROFILE,
        texts: TEXTS,
      }),
    ).toThrow(
      '"brokeredApps" is not a list of Brokered Apps. Each entry declares one application\'s prefix, name, description, base URL and redirect URIs.',
    );
  });

  it("refuses a layer whose clients are not a list, whichever layer it is", () => {
    const base = { ...BASE, clients: { clientId: "brokered-app-public" } };

    expect(() =>
      derive("production", {
        base,
        testing: TESTING,
        userProfile: PROFILE,
        texts: TEXTS,
      }),
    ).toThrow(
      'A layer sets "clients" to something other than a list of clients.',
    );
  });

  it("refuses a testing layer declaring one, where a stand-in client belongs", () => {
    expect(() =>
      derive("testing", declaration({ brokeredApps: [LOSTATNIGHT] }), ISSUER),
    ).toThrow(
      'The testing layer declares "brokeredApps", and only the base may: a stand-in client exists for the tests and is declared as a client there, where a Brokered App is one of the applications themselves. broker/README.md says which layer an addition belongs in.',
    );
  });
});

/** A declaration whose imitation of `github` runs through `providerId`, which
 *  is the one thing the cases below vary. */
const imitatingGitHubThrough = (providerId: string) =>
  derive(
    "testing",
    {
      base: {
        ...BASE,
        identityProviders: [{ alias: "github", providerId: "github" }],
      },
      testing: {
        identityProviders: [
          { alias: "mock-identity-source-github", providerId },
        ],
      },
      userProfile: PROFILE,
      texts: TEXTS,
    },
    ISSUER,
  );

describe("refusing an imitation that proves nothing about the source it imitates", () => {
  it("refuses one running through another provider than the source it imitates", () => {
    expect(() => imitatingGitHubThrough("citsci-github")).toThrow(
      '"mock-identity-source-github" imitates "github" but runs through ' +
        '"citsci-github" where "github" runs through "github". An imitation ' +
        "proves nothing about a launch source it does not share a provider with.",
    );
  });

  it("builds one that shares the provider", () => {
    expect(() => imitatingGitHubThrough("github")).not.toThrow();
  });
});

/** A declaration whose base declares flows, which only these cases and the
 *  real one do. */
const declaringFlows = (authenticationFlows: unknown[]) => ({
  base: { ...BASE, authenticationFlows },
  testing: TESTING,
  userProfile: PROFILE,
  texts: TEXTS,
});

/** The flow every case below hangs its graph from, since only a top-level one
 *  is reached from nothing. */
const TOP_LEVEL_FLOW = {
  alias: "citsci first broker login",
  topLevel: true,
};

/** A cycle through the top-level flow, which has no tree to draw. */
const CYCLE = declaringFlows([
  {
    ...TOP_LEVEL_FLOW,
    authenticationExecutions: [{ flowAlias: "citsci one", priority: 10 }],
  },
  {
    alias: "citsci one",
    authenticationExecutions: [
      { flowAlias: TOP_LEVEL_FLOW.alias, priority: 10 },
    ],
  },
]);

describe("refusing a flow graph Keycloak would import anyway", () => {
  it("refuses a flow holding a subflow no flow declares", () => {
    const typo = declaringFlows([
      {
        ...TOP_LEVEL_FLOW,
        authenticationExecutions: [
          {
            flowAlias: "citsci join the Person holding this adress",
            priority: 10,
          },
        ],
      },
    ]);

    expect(() => derive("production", typo)).toThrow(
      'Flow "citsci first broker login" holds a subflow "citsci join the Person holding this adress", which no flow declares.',
    );
  });

  it("refuses two executions of one flow sharing a priority", () => {
    const tied = declaringFlows([
      {
        ...TOP_LEVEL_FLOW,
        authenticationExecutions: [
          { authenticator: "idp-review-profile", priority: 10 },
          { authenticator: "idp-auto-link", priority: 10 },
        ],
      },
    ]);

    expect(() => derive("production", tied)).toThrow(
      'Flow "citsci first broker login" gives two executions the priority 10, which leaves their order to Keycloak.',
    );
  });

  it("refuses a declared subflow nothing holds, which reads as live", () => {
    const dead = declaringFlows([
      { ...TOP_LEVEL_FLOW, authenticationExecutions: [] },
      { alias: "citsci refuse an unverified address", topLevel: false },
    ]);

    expect(() => derive("production", dead)).toThrow(
      'Flow "citsci refuse an unverified address" is declared and nothing holds it, so it is dead. A subflow is reached from one execution; a flow reached from none is topLevel.',
    );
  });

  it("refuses a subflow two executions hold, whose order is then two orders", () => {
    const twice = declaringFlows([
      {
        ...TOP_LEVEL_FLOW,
        authenticationExecutions: [
          { flowAlias: "citsci refuse an unverified address", priority: 10 },
          { flowAlias: "citsci refuse an unverified address", priority: 20 },
        ],
      },
      { alias: "citsci refuse an unverified address", topLevel: false },
    ]);

    expect(() => derive("production", twice)).toThrow(
      'Flow "citsci refuse an unverified address" is held by 2 executions, and a subflow is reached from one.',
    );
  });

  it("refuses two subflows holding each other, which no top-level flow reaches", () => {
    const loop = declaringFlows([
      { ...TOP_LEVEL_FLOW, authenticationExecutions: [] },
      {
        alias: "citsci one",
        authenticationExecutions: [{ flowAlias: "citsci other", priority: 10 }],
      },
      {
        alias: "citsci other",
        authenticationExecutions: [{ flowAlias: "citsci one", priority: 10 }],
      },
    ]);

    expect(() => derive("production", loop)).toThrow(
      'Flow "citsci one" is reached from no top-level flow, only through subflows holding each other, so it is dead.',
    );
  });

  it("refuses a top-level flow an execution holds, which is a cycle through it", () => {
    expect(() => derive("production", CYCLE)).toThrow(
      'Flow "citsci first broker login" is topLevel and an execution holds it. A top-level flow is reached from none.',
    );
  });

  it("derives the declaration this repository holds", () => {
    expect(() => derive("production", readDeclaration())).not.toThrow();
  });
});

describe("the first broker login flow, drawn", () => {
  it("draws the tree broker/README.md carries", () => {
    const { base } = readDeclaration();
    const root = base["firstBrokerLoginFlow"] as string;

    expect(fencedTree(root)).toBe(renderFlowTree(base, root));
  });

  it("refuses to draw a cycle, where walking it would overflow the stack", () => {
    expect(() => renderFlowTree(CYCLE.base, TOP_LEVEL_FLOW.alias)).toThrow(
      'Flow "citsci first broker login" is topLevel and an execution holds it.',
    );
  });
});

/**
 * The fenced block in `broker/README.md` whose first line names the flow. That
 * first line is how the block is found, so the drawing identifies itself and
 * nothing in the prose has to mark it.
 */
function fencedTree(rootAlias: string): string {
  const readme = readFileSync(
    join(import.meta.dirname, "../broker/README.md"),
    "utf8",
  );
  const [drawn, ...also] = [...readme.matchAll(/```text\n([\s\S]*?)```/g)]
    .map((block) => (block[1] ?? "").trimEnd())
    .filter((block) => block.startsWith(`${rootAlias}\n`));
  if (drawn === undefined || also.length > 0) {
    throw new Error(
      `broker/README.md holds ${also.length + (drawn === undefined ? 0 : 1)} fenced blocks beginning "${rootAlias}", and the case below compares one.`,
    );
  }
  return drawn;
}
