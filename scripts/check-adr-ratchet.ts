// An ADR is short, and a new one is a deliberate act (docs/agents/domain.md,
// "When a decision needs an ADR"). Fails when an ADR passes the limits which
// that section gives, or when `docs/adr/` has more ADRs than recorded. An ADR
// that is already past a limit has its figure in `adr-ratchet.json`, and that
// figure may only fall.
//
//   node scripts/check-adr-ratchet.ts            # the gate
//   node scripts/check-adr-ratchet.ts --update   # record lower figures, and the number of ADRs
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { basename } from "node:path";
import { retirement } from "./doc-pointers.ts";

interface Shape {
  words: number;
  options: number;
  otherSections: number;
}

interface Baseline {
  adrs: number;
  pastTheLimit: Record<string, Partial<Shape>>;
}

const BASELINE = "scripts/adr-ratchet.json";
const RULE = "docs/agents/domain.md";
const KEYS = ["words", "options", "otherSections"] as const;

// The limits are read from the rule, so that its numbers are the only copy.
function limits(): Shape {
  const rule = readFileSync(RULE, "utf8").replace(/\s+/g, " ");
  const read = (pattern: RegExp) => {
    const found = pattern.exec(rule)?.[1];
    if (found === undefined)
      throw new Error(`${RULE} no longer gives the limit ${pattern}`);
    return Number(found);
  };
  return {
    words: read(/at most (\d+) words/),
    options: read(/at most (\d+) rejected options/),
    otherSections: 0,
  };
}

function shapeOf(text: string): Shape {
  const shape: Shape = { words: 0, options: 0, otherSections: 0 };
  shape.words = text.split(/\s+/).filter(Boolean).length;
  let inOptions = false;
  for (const line of text.split("\n")) {
    if (/^#{2,} /.test(line)) {
      inOptions = /^## Considered Options\s*$/.test(line);
      if (!inOptions) shape.otherSections += 1;
    } else if (inOptions && /^([-*+]|\d+\.) /.test(line)) shape.options += 1;
  }
  return shape;
}

// Untracked files too: the author of a new ADR runs this before `git add`.
function liveAdrs(): Map<string, Shape> {
  const paths = execFileSync(
    "git",
    ["ls-files", "-z", "-co", "--exclude-standard", "docs/adr/*.md"],
    { encoding: "utf8" },
  )
    .split("\0")
    .filter(Boolean);
  const live = new Map<string, Shape>();
  for (const path of new Set(paths)) {
    let text: string;
    try {
      text = readFileSync(path, "utf8");
    } catch {
      continue; // listed by git, deleted in the working tree
    }
    if (retirement(text) === undefined)
      live.set(basename(path).slice(0, 4), shapeOf(text));
  }
  return live;
}

const limit = limits();
const live = liveAdrs();
const baseline: Baseline = JSON.parse(readFileSync(BASELINE, "utf8"));
const ceiling = (adr: string): Shape => {
  const top = { ...limit };
  for (const key of KEYS)
    top[key] = Math.max(limit[key], baseline.pastTheLimit[adr]?.[key] ?? 0);
  return top;
};

if (process.argv.includes("--update")) {
  const next: Baseline = { adrs: live.size, pastTheLimit: {} };
  for (const [adr, shape] of live) {
    const top = ceiling(adr);
    const kept: Partial<Shape> = {};
    for (const key of KEYS) {
      const figure = Math.min(shape[key], top[key]);
      if (figure > limit[key]) kept[key] = figure;
    }
    if (Object.keys(kept).length > 0) next.pastTheLimit[adr] = kept;
  }
  writeFileSync(BASELINE, `${JSON.stringify(next, null, 2)}\n`);
  console.log(`check-adr-ratchet: recorded in ${BASELINE}`);
  process.exit(0);
}

const LABEL = {
  words: "words",
  options: "rejected options",
  otherSections: "sections other than Considered Options",
};
const problems: string[] = [];
let fallen = live.size < baseline.adrs;
for (const [adr, shape] of live) {
  const top = ceiling(adr);
  for (const key of KEYS) {
    if (shape[key] > top[key])
      problems.push(
        `ADR-${adr}: ${shape[key]} ${LABEL[key]}, at most ${top[key]}`,
      );
    if (top[key] > limit[key] && shape[key] < top[key]) fallen = true;
  }
}
if (problems.length > 0)
  problems.push(
    "Move the detail to the place that the table in the rule gives, or delete it. `--update` never raises a limit.",
  );
if (live.size > baseline.adrs)
  problems.push(
    `${live.size} ADRs, recorded ${baseline.adrs}. If the decision meets the three conditions and no ADR has its topic, \`--update\` records the new number.`,
  );

if (fallen)
  console.log(
    "check-adr-ratchet: lower than recorded, `--update` keeps it there.",
  );
if (problems.length > 0) {
  console.error(
    `check-adr-ratchet: see ${RULE}, "When a decision needs an ADR":`,
  );
  for (const problem of problems) console.error(`  ${problem}`);
  process.exit(1);
}
