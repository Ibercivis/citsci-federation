import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { Realm } from "../broker/realm/derive.ts";
import { checkFlows, renderFlowTree } from "../broker/realm/flows.ts";

/**
 * Laws `checkFlows` and `renderFlowTree` hold over generated flow forests,
 * where `realm-derivation.test.ts` holds them to worked examples. The examples
 * show each broken graph refused; only a generator shows every sound one
 * accepted and drawn, in any order.
 *
 * Both laws come from an oracle spike on the derivation (issue #425), run with
 * `@tanstack/oracles`. It held eight laws, all still on
 * `spike/issue-425-realm-laws`. Only these two stay, in plain `fast-check`.
 * Issue #431 runs the oracles again.
 *
 * The rest of the derivation is held to worked examples alone. Laws over
 * generated declarations found the gaps those examples now pin, and were
 * dropped: they restated the examples, and their generator had to follow
 * every change to the declaration's shape.
 *
 * Both laws were calibrated by breaking `flows.ts` by hand, which a test file
 * cannot keep. Each break below has to meet its own refusal, so a graph
 * refused by the wrong rule still fails.
 */

type Entry = Record<string, unknown>;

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
// The laws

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

describe("tree: checkFlows accepts exactly a forest rooted at the top-level flows", () => {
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

describe("drawing: renderFlowTree draws the tree the list flattens", () => {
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
