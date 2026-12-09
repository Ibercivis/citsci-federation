// Deploys the composition on this host (deploy/README.md).
//
//     deploy/deploy.sh [--env PATH] [--ref BRANCH-OR-SHA] [--reset]
//
// deploy.sh runs this file on the Node that deploy/node.sh pins.
//
// --reset deletes every database first. Without it, data is kept.
//
// This repository is public and so are its workflow logs. What this prints
// shows no password and no address. The full output goes to deploy/logs/,
// which only the user who runs it can read.
//
// Node built-ins only, run with its types stripped: a package installed on
// the host would run as the docker group.
//
// This file is the order of the steps. Each step refuses before the next one
// runs, and how it does what it does is in the module it comes from.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { checkAnswers } from "./answers.ts";
import { apps } from "./apps.ts";
import { checkOutAndRunAgain, checkOutApplications } from "./checkout.ts";
import { cmd } from "./command.ts";
import { environmentOf, readEnvFile } from "./env.ts";
import {
  build,
  projectOf,
  renderDevelopment,
  renderProjects,
  ruleProblems,
  start,
  wipe,
} from "./projects.ts";
import { openSession } from "./session.ts";
import { shellOf } from "./shell.ts";
import { type Django, migrateAndSeed } from "./steps.ts";

const USAGE = "usage: deploy.ts [--env PATH] [--ref BRANCH-OR-SHA] [--reset]";

let options;
try {
  options = parseArgs({
    options: {
      env: { type: "string" },
      ref: { type: "string", default: "main" },
      reset: { type: "boolean", default: false },
    },
  }).values;
} catch {
  console.error(USAGE);
  process.exit(2);
}
const { ref, reset } = options;

const root = resolve(import.meta.dirname, "..");
const envFile = resolve(options.env ?? resolve(root, ".env.staging"));
process.chdir(root);

const session = openSession();

const { values: env, problems } = readEnvFile(envFile);
session.refuse(problems);
const shell = shellOf(session, environmentOf(env));
const { git, say } = shell;

if (git`status --porcelain` !== "") {
  shell.die(
    "this checkout has local changes, and only commits on main are deployed",
  );
}
if (!session.afterCheckout) {
  checkOutAndRunAgain(session, shell, { ref, reset, envFile });
}
say(`deploying ${git`rev-parse --short HEAD`}`);

const folders = checkOutApplications(shell);

const development = renderDevelopment(shell);
const projects = renderProjects(shell, envFile);
shell.refuse(
  ruleProblems(
    projects,
    development,
    env,
    readFileSync("deploy/Caddyfile.staging", "utf8"),
  ),
  "the configuration breaks the rules above",
);

// Before stopping or wiping anything, so a failed build leaves the previous
// deploy running.
build(shell, projects);
if (reset) wipe(shell, projects);
start(shell, projects);

// deploy/steps.ts's, with their output in the private log.
const django: Django = {
  manage: (app) =>
    cmd`docker ${projectOf(projects, app).args} exec -T ${app.django[0]} python manage.py`,
  run: shell.run,
  note: shell.note,
};
const seeded = apps
  .map((app) => migrateAndSeed(app, django, env["SEED_PASSWORD"]))
  .every(Boolean);
say(`migrations and seeds: ${seeded ? "ok" : "FAILED"}`);
const answered = checkAnswers(shell, projects, env);

say(`deployed: federation ${git`rev-parse --short HEAD`}`);
for (const folder of folders) {
  say(`deployed: ${folder} ${git`-C apps/${folder} rev-parse --short HEAD`}`);
}
process.exit(seeded && answered ? 0 : 1);
