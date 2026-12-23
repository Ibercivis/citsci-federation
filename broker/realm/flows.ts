/**
 * The Broker's authentication flows as a tree. The realm format declares them
 * as a flat list, so `base.json` does not show a break in the tree.
 * `derive()` calls `checkFlows`, so a break fails the image build and not a
 * sign-in.
 */

import type { Realm } from "./derive.ts";

interface Execution {
  authenticator?: string;
  flowAlias?: string;
  requirement?: string;
  priority?: number;
}

interface Flow {
  alias: string;
  description?: string;
  topLevel?: boolean;
  authenticationExecutions?: Execution[];
}

/** Keycloak reads a missing `priority` as 0, so a missing one can tie. */
const priorityOf = (execution: Execution) => execution.priority ?? 0;

/**
 * Keycloak imports a `flowAlias` that names no flow without an error. When two
 * executions of a flow have the same `priority`, Keycloak decides their order.
 */
export function checkFlows(realm: Realm): void {
  const flows = declaredFlows(realm);
  const declared = new Set<string>();
  for (const { alias } of flows) {
    if (declared.has(alias)) {
      throw new Error(`Flow "${alias}" is declared twice.`);
    }
    declared.add(alias);
  }
  const reached = new Map<string, number>();

  for (const flow of flows) {
    const priorities = new Set<number>();
    for (const execution of flow.authenticationExecutions ?? []) {
      if (priorities.has(priorityOf(execution))) {
        throw new Error(
          `Flow "${flow.alias}" gives two executions the priority ${priorityOf(execution)}, which leaves their order to Keycloak.`,
        );
      }
      priorities.add(priorityOf(execution));

      const subflow = execution.flowAlias;
      if (subflow === undefined) continue;
      if (!declared.has(subflow)) {
        throw new Error(
          `Flow "${flow.alias}" holds a subflow "${subflow}", which no flow declares.`,
        );
      }
      reached.set(subflow, (reached.get(subflow) ?? 0) + 1);
    }
  }

  for (const flow of flows) {
    if (flow.topLevel === true) continue;
    const count = reached.get(flow.alias) ?? 0;
    if (count === 0) {
      throw new Error(
        `Flow "${flow.alias}" is declared and nothing holds it, so it is dead. A subflow is reached from one execution; a flow reached from none is topLevel.`,
      );
    }
    if (count > 1) {
      throw new Error(
        `Flow "${flow.alias}" is held by ${count} executions, and a subflow is reached from one.`,
      );
    }
  }

  for (const flow of flows) {
    if (flow.topLevel === true && reached.has(flow.alias)) {
      throw new Error(
        `Flow "${flow.alias}" is topLevel and an execution holds it. A top-level flow is reached from none.`,
      );
    }
  }

  // Each subflow is held exactly once here, so one this walk misses is in a ring.
  const byAlias = new Map(flows.map((flow) => [flow.alias, flow]));
  const live = new Set<string>();
  const walk = (flow: Flow) => {
    live.add(flow.alias);
    for (const execution of flow.authenticationExecutions ?? []) {
      const subflow = byAlias.get(execution.flowAlias ?? "");
      if (subflow !== undefined && !live.has(subflow.alias)) walk(subflow);
    }
  };
  for (const flow of flows) if (flow.topLevel === true) walk(flow);
  for (const flow of flows) {
    if (!live.has(flow.alias)) {
      throw new Error(
        `Flow "${flow.alias}" is reached from no top-level flow, only through subflows holding each other, so it is dead.`,
      );
    }
  }
}

export function renderFlowTree(realm: Realm, rootAlias: string): string {
  checkFlows(realm);
  const declared = new Map(
    declaredFlows(realm).map((flow) => [flow.alias, flow]),
  );
  const root = declared.get(rootAlias);
  if (root === undefined) {
    throw new Error(`No flow is declared as "${rootAlias}".`);
  }

  const lines: { indent: string; name: string; requirement: string }[] = [
    { indent: "", name: rootAlias, requirement: "" },
  ];
  const walk = (flow: Flow, depth: number) => {
    const executions = (flow.authenticationExecutions ?? []).toSorted(
      (one, other) => priorityOf(one) - priorityOf(other),
    );
    for (const execution of executions) {
      const name = execution.flowAlias ?? execution.authenticator ?? "";
      lines.push({
        indent: "  ".repeat(depth),
        name,
        requirement: execution.requirement ?? "",
      });
      const subflow =
        execution.flowAlias === undefined
          ? undefined
          : declared.get(execution.flowAlias);
      if (subflow !== undefined) walk(subflow, depth + 1);
    }
  };
  walk(root, 1);

  const column =
    Math.max(
      ...lines
        .filter((line) => line.requirement !== "")
        .map((line) => line.indent.length + line.name.length),
    ) + 2;
  return lines
    .map(({ indent, name, requirement }) =>
      requirement === ""
        ? `${indent}${name}`
        : `${indent}${name}`.padEnd(column) + requirement,
    )
    .join("\n");
}

const declaredFlows = (realm: Realm): Flow[] =>
  (realm["authenticationFlows"] ?? []) as Flow[];
