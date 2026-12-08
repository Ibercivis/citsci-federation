import { isDeepStrictEqual } from "node:util";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  type Declaration,
  type Realm,
  derive,
  readDeclaration,
} from "../broker/realm/derive.ts";
import { checkFlows, renderFlowTree } from "../broker/realm/flows.ts";

/**
 * Laws the realm derivation holds over generated declarations, where
 * `realm-derivation.test.ts` holds it to worked examples.
 *
 * Each law is a function returning what it finds wrong, so one function serves
 * the property and its calibration: a corruption of the derived realm the law
 * has to report. A law that reports nothing under its calibration checks
 * nothing. The refusals of laws 2, 6 and 7, and the drawing of law 8, are
 * calibrated by breaking the code instead, which a test file cannot keep.
 */

const PLACEHOLDER = "${MOCK_IDENTITY_SOURCE_ISSUER}";

const PROFILE = { attributes: [{ name: "email" }] };

type Entry = Record<string, unknown>;

type Layer = "base" | "testing";

const list = (realm: Realm, field: string): Entry[] =>
  (realm[field] ?? []) as Entry[];

/** What law 2 calls an entry's key. Its own list, not `keyOf` in derive.ts,
 *  so a change there cannot change what the law asks. */
const keyOf = (entry: Entry): unknown =>
  entry["clientId"] ?? entry["alias"] ?? entry["username"];

// ---------------------------------------------------------------------------
// Declarations

/** Text with no `$`, `_` or `-` in it, so nothing generated spells a
 *  placeholder, a client id written from a prefix, or the issuer. */
const text = fc.stringMatching(/^[A-Za-z0-9 .,:/]{1,24}$/);

/** The only generated value holding `_` after `://`, so counting it in a realm
 *  counts where it was written. */
const issuerArb = fc.nat().map((n) => `http://issuer_${n}.localhost:8090`);

/** A value of the testing layer, with the issuer's placeholder once, twice in
 *  one string, or not at all. */
const layerValue = fc.oneof(
  text,
  fc.constant(PLACEHOLDER),
  text.map((path) => `${PLACEHOLDER}/${path}`),
  fc.constant(`${PLACEHOLDER}/a/${PLACEHOLDER}`),
);

/** What a Brokered App's entry has to declare. */
const REQUIRED_FIELDS = [
  "prefix",
  "name",
  "description",
  "baseUrl",
  "redirectUris",
] as const;

/** The client id derive.ts writes from a prefix, spelled here so the laws do
 *  not take it from the code they check. */
const clientIdOf = (prefix: unknown) => `\${${String(prefix)}_CLIENT_ID}`;

const brokeredAppArb = (prefix: string) =>
  fc.record(
    {
      prefix: fc.constant(prefix),
      name: text,
      description: text,
      baseUrl: fc.constant(`\${${prefix}_BASE_URL}`),
      redirectUris: fc.array(text, { minLength: 1, maxLength: 3 }),
      backchannelLogoutUrl: text,
    },
    {
      requiredKeys: [...REQUIRED_FIELDS],
    },
  );

const brokeredAppsArb = fc
  .uniqueArray(fc.stringMatching(/^[A-Z][A-Z0-9_]{0,9}$/), { maxLength: 4 })
  .chain((prefixes) => fc.tuple(...prefixes.map(brokeredAppArb)));

/** Keys for one field, each in the base or in the testing layer and never in
 *  both, since a layer re-declaring a key is refused. */
const keysArb = (key: fc.Arbitrary<string>) =>
  fc.uniqueArray(fc.tuple(key, fc.boolean()), {
    selector: ([name]) => name,
    maxLength: 4,
  });

const slug = fc.stringMatching(/^[a-z][a-z0-9]{0,11}$/);

/** One field's entries, written per layer: only the testing layer's carry the
 *  issuer's placeholder, since only that layer has it written in. */
const fieldArb = (make: (key: string, value: string) => Entry) =>
  keysArb(slug).chain((keys) =>
    fc
      .tuple(
        ...keys.map(([key, inTesting]) =>
          (inTesting ? layerValue : text).map((value) => ({
            entry: make(key, value),
            inTesting,
          })),
        ),
      )
      .map((made) => ({
        base: made.filter((one) => !one.inTesting).map((one) => one.entry),
        testing: made.filter((one) => one.inTesting).map((one) => one.entry),
      })),
  );

const FIELDS: Record<string, (key: string, value: string) => Entry> = {
  clients: (key, value) => ({ clientId: key, redirectUris: [value] }),
  identityProviders: (key, value) => ({
    alias: `idp ${key}`,
    providerId: "oidc",
    config: { issuer: value },
  }),
  users: (key, value) => ({ username: key, firstName: value }),
  clientScopes: (key, value) => ({ name: key, description: value }),
};

/** The fields a layer declares, leaving out the empty ones, so a layer also
 *  declares fields the other does not. */
const nonEmpty = (fields: Record<string, Entry[]>): Realm =>
  Object.fromEntries(
    Object.entries(fields).filter(([, entries]) => entries.length > 0),
  );

// ---------------------------------------------------------------------------
// Flows, generated as the tree they are and flattened as the realm lists them

const REQUIREMENTS = ["REQUIRED", "ALTERNATIVE", "CONDITIONAL", "DISABLED"];

interface Step {
  requirement: string;
  priority: number;
  holds: { authenticator: string } | { tree: Tree };
}
/** A flow's steps, in the order they run. */
interface Tree {
  steps: Step[];
}

const { tree: treeArb } = fc.letrec<{ tree: Tree; step: Step }>((tie) => ({
  tree: fc
    .uniqueArray(tie("step"), {
      selector: (step) => step.priority,
      maxLength: 4,
    })
    .map((steps) => ({
      steps: steps.toSorted((one, other) => one.priority - other.priority),
    })),
  step: fc.record({
    requirement: fc.constantFrom(...REQUIREMENTS),
    priority: fc.integer({ min: 0, max: 50 }),
    holds: fc.oneof(
      { maxDepth: 3, depthSize: "small" },
      fc.record({ authenticator: fc.stringMatching(/^[a-z][a-z-]{0,24}$/) }),
      fc.record({ tree: tie("tree") }),
    ),
  }),
}));

/** A tree whose flows have aliases, every one distinct across the forest. */
interface NamedFlow {
  alias: string;
  steps: {
    requirement: string;
    priority: number;
    holds: { authenticator: string } | { flow: NamedFlow };
  }[];
}

function withAliases(trees: Tree[]): NamedFlow[] {
  let next = 0;
  const name = (tree: Tree): NamedFlow => ({
    alias: `flow ${next++}`,
    steps: tree.steps.map(({ requirement, priority, holds }) => ({
      requirement,
      priority,
      holds: "tree" in holds ? { flow: name(holds.tree) } : holds,
    })),
  });
  return trees.map(name);
}

/** The realm's flat list: one flow per tree node, a subflow named by its
 *  alias, and a priority of 0 sometimes left out, which is what it means. */
function flattened(roots: NamedFlow[]): Entry[] {
  const flows: Entry[] = [];
  const visit = (flow: NamedFlow, topLevel: boolean) => {
    flows.push({
      alias: flow.alias,
      topLevel,
      authenticationExecutions: flow.steps.map(
        ({ requirement, priority, holds }) => ({
          ...("flow" in holds
            ? { flowAlias: holds.flow.alias }
            : { authenticator: holds.authenticator }),
          requirement,
          ...(priority === 0 ? {} : { priority }),
        }),
      ),
    });
    for (const { holds } of flow.steps) {
      if ("flow" in holds) visit(holds.flow, false);
    }
  };
  for (const root of roots) visit(root, true);
  return flows;
}

/** A permutation of `items`, so nothing may depend on the order they are
 *  listed in. */
const shuffled = <T>(items: T[]) =>
  fc.shuffledSubarray(items, {
    minLength: items.length,
    maxLength: items.length,
  });

/** A forest: its trees, and its flows as a realm would list them, in any
 *  order and with each flow's executions in any order. */
const forestArb = fc
  .array(treeArb, { minLength: 1, maxLength: 3 })
  .map(withAliases)
  .chain((roots) =>
    fc
      .tuple(
        ...flattened(roots).map((flow) =>
          shuffled(flow["authenticationExecutions"] as Entry[]).map(
            (executions) => ({
              ...flow,
              authenticationExecutions: executions,
            }),
          ),
        ),
      )
      .chain(shuffled)
      .map((flows) => ({ roots, flows })),
  );

/** The drawing `renderFlowTree` makes, made from the tree instead of the
 *  list: each step on its own line, two spaces deeper per level, and every
 *  requirement in one column two past the longest name. */
function drawn(root: NamedFlow): string {
  const rows: { name: string; requirement: string }[] = [];
  const visit = (flow: NamedFlow, depth: number) => {
    for (const { requirement, holds } of flow.steps) {
      const name = "flow" in holds ? holds.flow.alias : holds.authenticator;
      rows.push({ name: `${"  ".repeat(depth)}${name}`, requirement });
      if ("flow" in holds) visit(holds.flow, depth + 1);
    }
  };
  visit(root, 1);
  const column = Math.max(0, ...rows.map(({ name }) => name.length)) + 2;
  return [
    root.alias,
    ...rows.map(({ name, requirement }) => name.padEnd(column) + requirement),
  ].join("\n");
}

// ---------------------------------------------------------------------------
// The declaration, whole

const declarationArb: fc.Arbitrary<Declaration> = fc
  .record({
    brokeredApps: brokeredAppsArb,
    flows: fc.option(forestArb, { nil: undefined }),
    ...Object.fromEntries(
      Object.entries(FIELDS).map(([field, make]) => [field, fieldArb(make)]),
    ),
  })
  .map(({ brokeredApps, flows, ...fields }) => {
    const layers = fields as Record<
      string,
      { base: Entry[]; testing: Entry[] }
    >;
    const layerOf = (layer: Layer) =>
      nonEmpty(
        Object.fromEntries(
          Object.entries(layers).map(([field, both]) => [field, both[layer]]),
        ),
      );
    return {
      base: {
        realm: "citsci",
        enabled: true,
        ...layerOf("base"),
        ...(brokeredApps.length === 0 ? {} : { brokeredApps }),
        ...(flows === undefined ? {} : { authenticationFlows: flows.flows }),
      },
      testing: layerOf("testing"),
      userProfile: PROFILE,
    };
  });

/** The repository's own declaration, run first by every law over
 *  declarations, and the one the calibrations corrupt. */
const REAL_DECLARATION = readDeclaration();
const REAL_ISSUER = "http://issuer_0.localhost:8090";

interface Derived {
  declaration: Declaration;
  issuer: string;
  testing: Realm;
  production: Realm;
  demo: Realm;
  /** Production given an issuer, which it has no use for. */
  productionWithIssuer: Realm;
}

const derived = (declaration: Declaration, issuer: string): Derived => ({
  declaration,
  issuer,
  testing: derive("testing", declaration, issuer),
  production: derive("production", declaration),
  demo: derive("demo", declaration, issuer),
  productionWithIssuer: derive("production", declaration, issuer),
});

const realExample: [Declaration, string] = [REAL_DECLARATION, REAL_ISSUER];

/** Where a law first fails over generated declarations, the real one tried
 *  first, or undefined where it holds over all of them. */
const counterexample = (law: (realms: Derived) => string[]) =>
  fc.defaultReportMessage(
    fc.check(
      fc.property(declarationArb, issuerArb, (declaration, issuer) => {
        expect(law(derived(declaration, issuer))).toEqual([]);
      }),
      { examples: [realExample] },
    ),
  );

const occurrences = (haystack: string, needle: string) =>
  haystack.split(needle).length - 1;

// ---------------------------------------------------------------------------
// The laws

/** 1. Every Brokered App yields exactly one client: confidential, code flow
 *  only, PKCE S256, consent required, its audience and secret its own. */
function clientLaw({ declaration, production }: Derived): string[] {
  const entries = list(declaration.base, "brokeredApps");
  const clients = list(production, "clients");
  return entries.flatMap(({ prefix }) => {
    const clientId = clientIdOf(prefix);
    const theirs = clients.filter((client) => client["clientId"] === clientId);
    const [client] = theirs;
    if (theirs.length !== 1 || client === undefined) {
      return [`${String(prefix)} yields ${theirs.length} clients`];
    }
    const attributes = (client["attributes"] ?? {}) as Entry;
    const audiences = list(client, "protocolMappers")
      .filter((mapper) => mapper["protocolMapper"] === "oidc-audience-mapper")
      .map((mapper) => (mapper["config"] as Entry)["included.client.audience"]);
    const wanted: [string, unknown, unknown][] = [
      ["publicClient", client["publicClient"], false],
      ["standardFlowEnabled", client["standardFlowEnabled"], true],
      ["implicitFlowEnabled", client["implicitFlowEnabled"], false],
      ["directAccessGrantsEnabled", client["directAccessGrantsEnabled"], false],
      ["serviceAccountsEnabled", client["serviceAccountsEnabled"], false],
      ["consentRequired", client["consentRequired"], true],
      [
        "pkce.code.challenge.method",
        attributes["pkce.code.challenge.method"],
        "S256",
      ],
      ["secret", client["secret"], `\${${String(prefix)}_CLIENT_SECRET}`],
      ["audience", audiences, [clientId]],
    ];
    return wanted
      .filter(([, actual, expected]) => !isDeepStrictEqual(actual, expected))
      .map(
        ([field, actual]) =>
          `${clientId} has ${field} ${JSON.stringify(actual)}`,
      );
  });
}

/** 2. No list holds one `clientId`, `alias` or `username` twice. */
function uniqueLaw(realm: Realm): string[] {
  return Object.entries(realm).flatMap(([field, entries]) => {
    if (!Array.isArray(entries)) return [];
    const keys = (entries as Entry[])
      .map(keyOf)
      .filter((key) => typeof key === "string");
    return keys
      .filter((key, at) => keys.indexOf(key) !== at)
      .map((key) => `${field} holds "${key}" twice`);
  });
}

/** 3. In testing, each list starts with production's, in order. */
function addsLaw({ production, testing }: Derived): string[] {
  return Object.entries(production)
    .filter(([, entries]) => Array.isArray(entries))
    .filter(([field, entries]) => {
      const before = (entries as unknown[]).length;
      const after = (testing[field] ?? []) as unknown[];
      return !isDeepStrictEqual(after.slice(0, before), entries);
    })
    .map(([field]) => `testing's ${field} does not start with production's`);
}

/** 4. Production and demo are one realm, holding nothing of the testing
 *  layer. */
function modesLaw({ declaration, production, demo }: Derived): string[] {
  const found = isDeepStrictEqual(production, demo)
    ? []
    : ["demo differs from production"];
  for (const [field, entries] of Object.entries(declaration.testing)) {
    for (const entry of entries as Entry[]) {
      const key = keyOf(entry);
      const held = list(production, field).some((theirs) =>
        key === undefined
          ? isDeepStrictEqual(theirs, entry)
          : keyOf(theirs) === key,
      );
      if (held) {
        found.push(`production holds the testing layer's ${field} entry`);
      }
    }
  }
  return found;
}

/** 5. Testing keeps no placeholder, and holds the issuer wherever the layer
 *  held one; production is the same with or without the issuer. */
function issuerLaw({
  declaration,
  issuer,
  testing,
  production,
  productionWithIssuer,
}: Derived): string[] {
  const found: string[] = [];
  const realm = JSON.stringify(testing);
  if (realm.includes(PLACEHOLDER)) found.push("testing keeps a placeholder");
  const written = occurrences(JSON.stringify(declaration.testing), PLACEHOLDER);
  if (occurrences(realm, issuer) !== written) {
    found.push(
      `testing holds the issuer ${occurrences(realm, issuer)} times for ${written} placeholders`,
    );
  }
  if (!isDeepStrictEqual(production, productionWithIssuer)) {
    found.push("the issuer changes production");
  }
  return found;
}

/** 6. No derived realm holds a reference to an unvalued variable. */
function unvaluedLaw({ testing, production, demo }: Derived): string[] {
  return Object.entries({ testing, production, demo })
    .filter(([, realm]) => JSON.stringify(realm).includes("${undefined_"))
    .map(([mode]) => `${mode} holds \${undefined_`);
}

// ---------------------------------------------------------------------------

describe("laws the realm derivation holds over generated declarations", () => {
  it.each<[string, (realms: Derived) => string[]]>([
    [
      "1. client: every Brokered App yields one confidential, consenting, PKCE client of its own",
      clientLaw,
    ],
    [
      "2. unique: no derived realm holds a key twice",
      ({ testing, production }) => [
        ...uniqueLaw(testing),
        ...uniqueLaw(production),
      ],
    ],
    [
      "3. adds: in testing, each list starts with production's, in order",
      addsLaw,
    ],
    [
      "4. modes: production and demo are one realm, with nothing of the testing layer",
      modesLaw,
    ],
    [
      "5. issuer: testing keeps no placeholder, and production ignores the issuer",
      issuerLaw,
    ],
    [
      "6. unvalued: no derived realm references an unvalued variable",
      unvaluedLaw,
    ],
  ])("%s", (_name, law) => {
    expect(counterexample(law)).toBeUndefined();
  });
});

/** Every list of either layer holding entries with a key, so one can be
 *  declared twice. */
const keyedLists = (declaration: Declaration) =>
  (["base", "testing"] as const).flatMap((layer) =>
    Object.entries(declaration[layer]).flatMap(([field, entries]) =>
      Array.isArray(entries) &&
      (entries as Entry[]).some((entry) => keyOf(entry) !== undefined)
        ? [{ layer, field }]
        : [],
    ),
  );

/** One of the base's Brokered Apps, or the case is skipped where it declares
 *  none. */
function pickBrokeredApp(declaration: Declaration, pick: number) {
  const apps = list(declaration.base, "brokeredApps");
  fc.pre(apps.length > 0);
  const at = pick % apps.length;
  return { apps, at, app: apps[at] as Entry };
}

describe("2. unique: a declaration holding one key twice is refused, naming the field and the key", () => {
  it("refuses a Brokered App's prefix declared twice", () => {
    fc.assert(
      fc.property(declarationArb, fc.nat(), (declaration, pick) => {
        const { apps, at, app } = pickBrokeredApp(declaration, pick);
        const base = { ...declaration.base, brokeredApps: [...apps, app] };

        expect(() => derive("production", { ...declaration, base })).toThrow(
          `The base declares brokeredApps prefix "${String(app["prefix"])}" at brokeredApps[${at}] and brokeredApps[${apps.length}].`,
        );
      }),
    );
  });

  it("refuses a block client spelling a Brokered App's client id", () => {
    fc.assert(
      fc.property(declarationArb, fc.nat(), (declaration, pick) => {
        const { app } = pickBrokeredApp(declaration, pick);
        const clientId = clientIdOf(app["prefix"]);
        const clients = [...list(declaration.base, "clients"), { clientId }];
        const base = { ...declaration.base, clients };

        expect(() => derive("production", { ...declaration, base })).toThrow(
          `The base declares clients "${clientId}" twice. An entry is declared once.`,
        );
      }),
    );
  });

  it("refuses an entry either layer declares twice", () => {
    fc.assert(
      fc.property(
        declarationArb,
        issuerArb,
        fc.nat(),
        fc.nat(),
        (declaration, issuer, pickList, pickEntry) => {
          const lists = keyedLists(declaration);
          fc.pre(lists.length > 0);
          const { layer, field } = lists[pickList % lists.length] as {
            layer: Layer;
            field: string;
          };
          const declared = list(declaration[layer], field);
          const keyed = declared.filter((entry) => keyOf(entry) !== undefined);
          const entry = keyed[pickEntry % keyed.length] as Entry;
          const twice = {
            ...declaration[layer],
            [field]: [...declared, entry],
          };

          expect(() =>
            derive("testing", { ...declaration, [layer]: twice }, issuer),
          ).toThrow(
            `The ${layer === "base" ? "base" : "testing layer"} declares ${field} "${String(keyOf(entry))}" twice. An entry is declared once.`,
          );
        },
      ),
    );
  });
});

describe("6. unvalued: an incomplete Brokered App is refused, naming the field", () => {
  it("refuses an entry missing any field it has to declare", () => {
    fc.assert(
      fc.property(
        declarationArb,
        fc.nat(),
        fc.constantFrom(...REQUIRED_FIELDS),
        fc.constantFrom<unknown>(undefined, ""),
        (declaration, pick, field, blank) => {
          const { apps, at } = pickBrokeredApp(declaration, pick);
          const incomplete = apps.map((app, index) =>
            index === at
              ? {
                  ...app,
                  [field]:
                    field === "redirectUris" && blank === "" ? [] : blank,
                }
              : app,
          );
          const base = { ...declaration.base, brokeredApps: incomplete };

          expect(() => derive("production", { ...declaration, base })).toThrow(
            `The Brokered App the base declares at brokeredApps[${at}] has no ${field}.`,
          );
        },
      ),
    );
  });
});

// ---------------------------------------------------------------------------
// Flows

/** The flows, as a realm holding nothing else. */
const flowRealm = (flows: Entry[]): Realm => ({ authenticationFlows: flows });

const executionsOf = (flow: Entry) =>
  (flow["authenticationExecutions"] ?? []) as Entry[];

/** A priority none of the flow's executions has. */
const freePriority = (flow: Entry) =>
  Math.max(
    0,
    ...executionsOf(flow).map((one) => Number(one["priority"] ?? 0)),
  ) + 10;

const holding = (alias: string, flow: Entry): Entry => ({
  flowAlias: alias,
  requirement: "REQUIRED",
  priority: freePriority(flow),
});

/** Every flow in a tree, the root first. */
function flowsIn(root: NamedFlow): NamedFlow[] {
  return [
    root,
    ...root.steps.flatMap(({ holds }) =>
      "flow" in holds ? flowsIn(holds.flow) : [],
    ),
  ];
}

/** Every flow of the forest that is not top-level. */
const subflowsOf = (roots: NamedFlow[]) =>
  roots.flatMap((root) => flowsIn(root).slice(1));

interface Break {
  name: string;
  /** The refusal the break has to meet, so one met by another rule fails. */
  refusedFor: RegExp;
  /** The forest broken, or null where it has nothing to break. */
  apply: (
    forest: { roots: NamedFlow[]; flows: Entry[] },
    pick: number,
  ) => Entry[] | null;
}

/** A forest broken one way, leaving every other rule of `checkFlows`
 *  standing. */
const BREAKS: Break[] = [
  {
    name: "a ring of subflows nothing top-level reaches",
    refusedFor: /^Flow "ring \d" is reached from no top-level flow/,
    apply: ({ flows }, pick) => {
      const size = (pick % 3) + 1;
      const ring = Array.from({ length: size }, (_, at) => ({
        alias: `ring ${at}`,
        topLevel: false,
        authenticationExecutions: [
          {
            flowAlias: `ring ${(at + 1) % size}`,
            requirement: "REQUIRED",
            priority: 10,
          },
        ],
      }));
      return [...flows, ...ring];
    },
  },
  {
    name: "a subflow moved under its own descendants, which is a ring",
    refusedFor: /is reached from no top-level flow/,
    apply: ({ roots, flows }, pick) => {
      const subflows = subflowsOf(roots);
      if (subflows.length === 0) return null;
      const moved = subflows[pick % subflows.length] as NamedFlow;
      const below = flowsIn(moved).map((flow) => flow.alias);
      const into = below[pick % below.length] as string;
      return flows.map((flow) => {
        const kept = executionsOf(flow).filter(
          (execution) => execution["flowAlias"] !== moved.alias,
        );
        return flow["alias"] === into
          ? {
              ...flow,
              authenticationExecutions: [...kept, holding(moved.alias, flow)],
            }
          : { ...flow, authenticationExecutions: kept };
      });
    },
  },
  {
    name: "a top-level flow an execution in its own tree holds",
    refusedFor: /is topLevel and an execution holds it/,
    apply: ({ roots, flows }, pick) => {
      const root = roots[pick % roots.length] as NamedFlow;
      const inTree = flowsIn(root).map((flow) => flow.alias);
      const into = inTree[pick % inTree.length] as string;
      return flows.map((flow) =>
        flow["alias"] === into
          ? {
              ...flow,
              authenticationExecutions: [
                ...executionsOf(flow),
                holding(root.alias, flow),
              ],
            }
          : flow,
      );
    },
  },
  {
    name: "a subflow nothing holds",
    refusedFor: /^Flow "orphan" is declared and nothing holds it/,
    apply: ({ flows }) => [
      ...flows,
      { alias: "orphan", topLevel: false, authenticationExecutions: [] },
    ],
  },
  {
    name: "a subflow whose holding execution is gone",
    refusedFor: /is declared and nothing holds it/,
    apply: ({ roots, flows }, pick) => {
      const subflows = subflowsOf(roots);
      if (subflows.length === 0) return null;
      const orphaned = (subflows[pick % subflows.length] as NamedFlow).alias;
      return flows.map((flow) => ({
        ...flow,
        authenticationExecutions: executionsOf(flow).filter(
          (execution) => execution["flowAlias"] !== orphaned,
        ),
      }));
    },
  },
  {
    name: "two executions of one flow sharing a priority",
    refusedFor: /gives two executions the priority/,
    apply: ({ flows }, pick) => {
      const crowded = flows.filter((flow) => executionsOf(flow).length >= 2);
      if (crowded.length === 0) return null;
      const tied = crowded[pick % crowded.length] as Entry;
      return flows.map((flow) => {
        if (flow !== tied) return flow;
        const [first, second, ...rest] = executionsOf(flow) as [
          Entry,
          Entry,
          ...Entry[],
        ];
        return {
          ...flow,
          authenticationExecutions: [
            first,
            { ...second, priority: first["priority"] ?? 0 },
            ...rest,
          ],
        };
      });
    },
  },
  {
    name: "a flow declared twice",
    refusedFor: /^Flow "flow \d+" is declared twice/,
    apply: ({ flows }, pick) => [
      ...flows,
      { ...(flows[pick % flows.length] as Entry) },
    ],
  },
];

describe("7. tree: checkFlows accepts exactly a forest rooted at the top-level flows", () => {
  it("accepts any forest, listed in any order", () => {
    fc.assert(
      fc.property(forestArb, ({ flows }) => {
        expect(() => checkFlows(flowRealm(flows))).not.toThrow();
      }),
    );
  });

  it.each(BREAKS)("refuses $name", ({ refusedFor, apply }) => {
    fc.assert(
      fc.property(forestArb, fc.nat(), (forest, pick) => {
        const broken = apply(forest, pick);
        fc.pre(broken !== null);
        expect(() => checkFlows(flowRealm(broken))).toThrow(refusedFor);
      }),
    );
  });
});

describe("8. drawing: renderFlowTree draws the tree the list flattens", () => {
  it("draws each top-level flow as the tree it was made from", () => {
    fc.assert(
      fc.property(forestArb, ({ roots, flows }) => {
        for (const root of roots) {
          expect(renderFlowTree(flowRealm(flows), root.alias)).toBe(
            drawn(root),
          );
        }
      }),
    );
  });
});

// ---------------------------------------------------------------------------

/** The real declaration derived, then corrupted one way. */
const corrupted = (corrupt: (realms: Derived) => void): Derived => {
  const realms = structuredClone(derived(REAL_DECLARATION, REAL_ISSUER));
  corrupt(realms);
  return realms;
};

const firstClient = (realm: Realm) => list(realm, "clients")[0] as Entry;

describe("each law reports its calibration", () => {
  it.each<[string, (realms: Derived) => string[], (realms: Derived) => void]>([
    [
      "1. client: a Brokered App's client made public",
      clientLaw,
      ({ production }) => {
        firstClient(production)["publicClient"] = true;
      },
    ],
    [
      "1. client: a Brokered App's client dropped",
      clientLaw,
      ({ production }) => {
        list(production, "clients").shift();
      },
    ],
    [
      "1. client: a Brokered App's secret another's",
      clientLaw,
      ({ production }) => {
        const [one, other] = list(production, "clients") as [Entry, Entry];
        one["secret"] = other["secret"];
      },
    ],
    [
      "2. unique: a client listed twice",
      ({ testing }) => uniqueLaw(testing),
      ({ testing }) => {
        list(testing, "clients").push({ ...firstClient(testing) });
      },
    ],
    [
      "3. adds: testing's clients reversed",
      addsLaw,
      ({ testing }) => {
        list(testing, "clients").reverse();
      },
    ],
    [
      "4. modes: demo differing from production",
      modesLaw,
      ({ demo }) => {
        demo["displayName"] = "Demo";
      },
    ],
    [
      "4. modes: production holding the testing layer's user",
      modesLaw,
      ({ declaration, production }) => {
        production["users"] = list(declaration.testing, "users");
      },
    ],
    [
      "5. issuer: a placeholder put back",
      issuerLaw,
      (realms) => {
        realms.testing = JSON.parse(
          JSON.stringify(realms.testing).replace(REAL_ISSUER, PLACEHOLDER),
        );
      },
    ],
    [
      "5. issuer: the issuer written into production",
      issuerLaw,
      ({ productionWithIssuer }) => {
        productionWithIssuer["displayName"] = REAL_ISSUER;
      },
    ],
    [
      "6. unvalued: a client id with no prefix behind it",
      unvaluedLaw,
      ({ production }) => {
        firstClient(production)["clientId"] = "${undefined_CLIENT_ID}";
      },
    ],
  ])("%s", (_name, law, corrupt) => {
    expect(law(derived(REAL_DECLARATION, REAL_ISSUER))).toEqual([]);
    expect(law(corrupted(corrupt))).not.toEqual([]);
  });
});
