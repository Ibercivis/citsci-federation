// The steps apps-up.sh takes once the composition is up: migrate, seed what is
// empty, and read every address back through the proxy. They are the staging
// deploy's, from deploy/steps.ts, run on the applications of the composition.
//
// The addresses come from the environment, which apps-up.sh fills from .env.
// SEED_PASSWORD, when set, is the seeded accounts' password.
import { spawnSync } from "node:child_process";
import { apps } from "../deploy/apps.ts";
import { cmd } from "../deploy/command.ts";
import {
  addresses,
  type Django,
  judge,
  migrateAndSeed,
  type Runner,
} from "../deploy/steps.ts";

const compose = cmd`docker compose -f compose.yaml -f compose.apps.yaml`;
const env = process.env;

const run: Runner = ([command, ...args], { input, output }) => {
  const stdout = { hidden: "ignore", read: "pipe", shown: "inherit" } as const;
  const result = spawnSync(command!, args, {
    stdio: [input === undefined ? "ignore" : "pipe", stdout[output], "inherit"],
    encoding: "utf8",
    ...(input === undefined ? {} : { input }),
  });
  return { status: result.status, stdout: result.stdout ?? "" };
};

const django: Django = {
  manage: (app) => cmd`${compose} exec -T ${app.django[0]} python manage.py`,
  run,
  note: console.log,
};

const composed = apps.filter((app) => app.kind === "composition");

console.log("\n== the data each application existed with before the Broker");
const seeded = composed
  .map((app) => migrateAndSeed(app, django, env["SEED_PASSWORD"] || undefined))
  .every(Boolean);

// Past a failed seed: the addresses are what somebody came for, and a seed
// that could not be read is worth less than knowing whether the composition
// answers at all.
console.log("\n== every address, read back through the proxy");
const mail = {
  url: `${env["MAIL_BASE_URL"]}/`,
  marker: "<title>Mailpit</title>",
};
let answered = true;
for (const { url, marker } of [...addresses(composed, env), mail]) {
  // Only the proxy's own authority (compose.yaml) vouches for the Broker's
  // certificate. Every other address is plain HTTP, which ignores it.
  const answer = run(
    cmd`curl -sS --max-time 15 --cacert proxy/data/ca/root.crt -w %{http_code} ${url}`,
    { output: "read" },
  ).stdout;
  const { passed, code } = judge(answer, marker);
  if (!passed) answered = false;
  console.log(`${(passed ? "ok" : "FAILED").padEnd(7)} ${code}  ${url}`);
  if (!passed)
    console.log(`             nothing in that answer said: ${marker}`);
}

process.exit(seeded && answered ? 0 : 1);
