// Deploys the composition on this host (deploy/README.md).
//
//     node deploy/deploy.ts [--env PATH] [--ref BRANCH-OR-SHA] [--reset]
//
// --reset deletes every database first. Without it, data is kept.
//
// This repository is public and so are its workflow logs. What this prints
// shows no password and no address. The full output goes to deploy/logs/,
// which only the user who runs it can read.
//
// Node built-ins only, run with its types stripped: a package installed on
// the host would run as the docker group.
import { spawnSync, type SpawnSyncOptions } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  rmdirSync,
  writeSync,
} from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { apps, EDGE, type App, outsideApps } from "./apps.ts";
import * as compose from "./compose.ts";
import {
  developmentValues,
  type Env,
  envProblems,
  isPrivate,
  parse,
  required,
} from "./env.ts";
import {
  type Config,
  caddyProblems,
  compositionProblems,
  outsideProblems,
} from "./rules.ts";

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
const ref = options.ref;
const reset = options.reset;

const root = resolve(import.meta.dirname, "..");
const envFile = resolve(options["env"] ?? resolve(root, ".env.staging"));
process.chdir(root);

// ------------------------------------------------------------------ output

// The run after the checkout changed keeps writing to the same log.
const parentLog = process.env["DEPLOY_LOG"];
const log =
  parentLog ??
  `deploy/logs/${new Date().toISOString().replace(/[-:]|\.\d+/g, "")}-${process.pid}.log`;
mkdirSync("deploy/logs", { recursive: true });
chmodSync("deploy/logs", 0o700);
const logFd = openSync(log, "a", 0o600);

/** To the private log only. */
const note = (text: string) => writeSync(logFd, `${text}\n`);

/** To the log and to the public output. */
function say(text: string) {
  note(text);
  writeSync(1, `${text}\n`);
}

function die(text: string): never {
  say(`deploy: ${text}`);
  process.exit(1);
}

// An error can quote what it was reading, and what the deploy reads holds the
// env file's values. Only the private log sees one.
process.on("uncaughtException", (error) => {
  note(error.stack ?? String(error));
  process.exit(1);
});

// One deploy at a time. The run after the checkout is started by the one
// holding the lock, which frees it when that run ends.
const lock = "deploy/logs/lock";
let holdsLock = false;
let reported = false;
process.on("exit", (code) => {
  if (holdsLock) rmdirSync(lock);
  if (code !== 0 && !reported) {
    say(`deploy: FAILED. The full output is in ${log} on the server`);
  }
});
for (const signal of ["SIGHUP", "SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => process.exit(1));
}
if (parentLog === undefined) {
  try {
    mkdirSync(lock);
  } catch {
    die(`another deploy is running. If none is, remove ${lock}`);
  }
  holdsLock = true;
}

// ------------------------------------------------- the env file, before anything

if (!existsSync(envFile))
  die("no env file. deploy/README.md says how to make one");
if (!isPrivate(envFile)) die("the env file is not private: chmod 600 it");

const env: Env = parse(readFileSync(envFile, "utf8"));
{
  const problems = envProblems(
    env,
    developmentValues(readFileSync(".env", "utf8")),
  );
  for (const problem of problems) say(`deploy: ${problem}`);
  if (problems.length > 0) process.exit(1);
}

// Compose prefers the environment's values to the file's. Clearing them,
// and handing it the file's, leaves the file as the only source.
const fromTheFile = new Set([
  ...required,
  ...Object.keys(env),
  "STAGING_PROXY_PORT",
]);
const childEnv: NodeJS.ProcessEnv = {
  ...Object.fromEntries(
    Object.entries(process.env).filter(
      ([name]) => !name.startsWith("COMPOSE_") && !fromTheFile.has(name),
    ),
  ),
  ...env,
};

// ------------------------------------------------------------------ processes

interface Run {
  /** Written to its standard input. Nothing is otherwise. */
  readonly input?: string;
  readonly env?: NodeJS.ProcessEnv;
}

function spawn(
  command: string,
  args: readonly string[],
  run: Run,
  stdout: "pipe" | number,
) {
  const spawnOptions: SpawnSyncOptions = {
    stdio: [run.input === undefined ? "ignore" : "pipe", stdout, logFd],
    env: run.env ?? childEnv,
    maxBuffer: 256 * 1024 * 1024,
    encoding: "utf8",
  };
  if (run.input !== undefined) spawnOptions.input = run.input;
  return spawnSync(command, args, spawnOptions);
}

/** Whether the command succeeded. Its output goes to the private log. */
const ok = (command: string, args: readonly string[], run: Run = {}): boolean =>
  spawn(command, args, run, logFd).status === 0;

/** Its standard output, or undefined when it failed. */
function read(
  command: string,
  args: readonly string[],
  run: Run = {},
): string | undefined {
  const result = spawn(command, args, run, "pipe");
  return result.status === 0 ? String(result.stdout) : undefined;
}

const git = (...args: string[]) => read("git", args)?.trim();

// ------------------------------------------------- the checkout, at that ref

if (git("status", "--porcelain") !== "") {
  die("this checkout has local changes, and only commits on main are deployed");
}

if (parentLog === undefined) {
  if (
    !ok("git", [
      "fetch",
      "--quiet",
      "--prune",
      "origin",
      "+refs/heads/*:refs/remotes/origin/*",
    ])
  ) {
    die("git could not fetch from origin");
  }
  const commit =
    git(
      "rev-parse",
      "--verify",
      "--quiet",
      `refs/remotes/origin/${ref}^{commit}`,
    ) ||
    git("rev-parse", "--verify", "--quiet", `${ref}^{commit}`) ||
    die("no such commit: the ref given");
  if (
    !ok("git", [
      "merge-base",
      "--is-ancestor",
      commit,
      "refs/remotes/origin/main",
    ])
  ) {
    die("the ref given is not on main");
  }
  for (const file of ["deploy/deploy.ts", "deploy/ssh-command.sh"]) {
    if (!ok("git", ["cat-file", "-e", `${commit}:${file}`])) {
      die("the ref given is from before deploy/deploy.ts");
    }
  }
  if (!ok("git", ["checkout", "--quiet", "--detach", commit])) {
    die("git could not check it out");
  }

  // The checkout may have replaced this very file, so it starts again.
  const reexec = spawnSync(
    process.execPath,
    [
      "deploy/deploy.ts",
      "--env",
      envFile,
      "--ref",
      commit,
      ...(reset ? ["--reset"] : []),
    ],
    { stdio: "inherit", env: { ...process.env, DEPLOY_LOG: log } },
  );
  // A run killed by a signal, or never started, reported nothing itself.
  if (reexec.status === null) {
    note(`the run after the checkout: ${reexec.error ?? reexec.signal}`);
  } else {
    reported = true;
  }
  process.exit(reexec.status ?? 1);
}
say(`deploying ${git("rev-parse", "--short", "HEAD")}`);

// ------------------------------------------------- the applications

// The applications of the composition are the ones scripts/checkout-apps.sh
// checks out on a laptop. It names its own folders: read any other way, the
// list goes empty on a reformatting of that script and nothing is checked.
const checkout = "./scripts/checkout-apps.sh";
if (
  !ok(checkout, []) ||
  !ok(checkout, ["--from", "/dev/stdin"], {
    input: outsideApps.map((app) => `${app.folder}|${app.remote}\n`).join(""),
  })
) {
  die("the applications could not be checked out");
}
const listed = read(checkout, ["--list"]);
if (listed === undefined) die("the application list could not be read");
const folders = [
  ...listed.split("\n").filter(Boolean),
  ...outsideApps.map((app) => app.folder),
];

// checkout-apps.sh leaves a changed checkout alone and succeeds.
for (const folder of folders) {
  const head = git("-C", `apps/${folder}`, "rev-parse", "HEAD");
  if (!head) die(`${folder} is not checked out`);
  const federation = git(
    "-C",
    `apps/${folder}`,
    "rev-parse",
    "origin/federation",
  );
  if (!federation) die(`${folder} has no federation branch`);
  if (
    head !== federation ||
    git("-C", `apps/${folder}`, "status", "--porcelain") !== ""
  ) {
    die(`${folder} is not at origin/federation, or has local changes`);
  }
}

// ------------------------------------------------- the configuration

interface Project {
  readonly label: string;
  readonly args: readonly string[];
}
const projects: readonly Project[] = [
  { label: "the composition", args: compose.composition(envFile) },
  ...outsideApps.map((app) => ({
    label: app.name,
    args: compose.outside(envFile, app),
  })),
];
const argsOf = (app: App): readonly string[] =>
  app.kind === "outside"
    ? compose.outside(envFile, app)
    : compose.composition(envFile);

const docker = (args: readonly string[], run?: Run) => ok("docker", args, run);

function render(args: readonly string[], label: string, run?: Run): Config {
  const text = read("docker", [...args, ...compose.CONFIG], run);
  if (text === undefined) die(`the configuration of ${label} does not render`);
  return JSON.parse(text) as Config;
}

// The rules the tests apply to a stand-in, applied here to what will run. The
// applications' own compose files are theirs to change, so this is the only
// place their configuration is read.
{
  const development = render(compose.development(), "the laptop", {
    env: {
      ...Object.fromEntries(
        Object.entries(process.env).filter(
          ([name]) =>
            ["PATH", "HOME"].includes(name) || name.startsWith("DOCKER_"),
        ),
      ),
      BROKER_MODE: "demo",
    },
  });
  const [staging, ...outside] = projects.map((p) => render(p.args, p.label));
  const problems = [
    ...compositionProblems(development, staging!, env),
    ...outsideApps.flatMap((app, index) =>
      outsideProblems(app, outside[index]!, env),
    ),
    ...caddyProblems(
      readFileSync("deploy/Caddyfile.staging", "utf8"),
      staging!,
      outside,
    ),
  ];
  for (const problem of problems) say(`deploy: ${problem}`);
  if (problems.length > 0) die("the configuration breaks the rules above");
}

// ------------------------------------------------- build, then start

// Before stopping or wiping anything, so a failed build leaves the previous
// deploy running.
say("building");
for (const { label, args } of projects) {
  if (!docker([...args, "build"]))
    die(`the images of ${label} could not be built`);
}

// The proxy reaches the applications outside the composition over this one
// network. It outlives every project, so a reset leaves it.
if (
  !docker(["network", "inspect", EDGE]) &&
  !docker(["network", "create", EDGE])
) {
  die(`the network ${EDGE} could not be made`);
}

if (reset) {
  say("reset: deleting every database");
  for (const { label, args } of projects.toReversed()) {
    const all = label === "the composition" ? ["--profile", "*"] : [];
    if (!docker([...args, ...all, "down", "-v", "--remove-orphans"])) {
      die(`the reset of ${label} failed`);
    }
  }
}

// Every container is made again. Several bind-mount files from the checkout,
// and a running one would keep the old ones. The databases and Keycloak
// restart too, with their volumes kept: sign-in is down while Keycloak starts.
say("starting");
for (const { label, args } of projects) {
  if (
    !docker([...args, "up", "-d", "--no-build", "--force-recreate", "--wait"])
  ) {
    die(`${label} did not start`);
  }
}

// ------------------------------------------------- migrations and seeds

const manage = (app: App, ...args: string[]) => [
  ...argsOf(app),
  "exec",
  "-T",
  app.django[0],
  "python",
  "manage.py",
  ...args,
];

/**
 * The seed runs only when the application holds no account at all. The
 * password reaches it on standard input, never on a command line.
 *
 * The seeds of the composition take it. The seeds outside set a constant of
 * their own, and CitSciSort's is in its public repository, so every account
 * they made is given it in the transaction that made it: a failed password
 * change leaves no account, and the next deploy seeds again.
 */
const SEED: Record<App["kind"], string> = {
  composition:
    'import sys; from django.core.management import call_command; call_command("seed_local", password=sys.stdin.read())',
  outside: `
import sys
from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.db import transaction
password = sys.stdin.read()
with transaction.atomic():
    call_command("seed_local")
    for user in get_user_model().objects.all():
        user.set_password(password)
        user.save(update_fields=["password"])
`,
};

function migrateAndSeed(app: App): boolean {
  note(`${app.name}: migrating`);
  if (!docker(manage(app, "migrate", "--noinput"))) {
    note(`${app.name}: migration failed, not seeding`);
    return false;
  }
  const after = app.kind === "outside" ? app.afterMigrate : undefined;
  if (after && !docker(manage(app, ...after))) return false;

  const accounts = read(
    "docker",
    manage(
      app,
      "shell",
      "-c",
      "from django.contrib.auth import get_user_model; print(get_user_model().objects.count())",
    ),
  )
    ?.replaceAll("\r", "")
    .trim()
    .split("\n")
    .at(-1);
  if (accounts === undefined || !/^\d+$/.test(accounts)) {
    note(`${app.name}: could not read the account count, not seeding`);
    return false;
  }
  if (accounts !== "0") {
    note(`${app.name}: ${accounts} accounts already, not seeding`);
    return true;
  }
  note(`${app.name}: seeding`);
  // The seed prints its password, so its output is not kept.
  return (
    spawn(
      "docker",
      manage(app, "shell", "-c", SEED[app.kind]),
      { input: env["SEED_PASSWORD"]! },
      "pipe",
    ).status === 0
  );
}

let failed = false;
const seeded = apps.map(migrateAndSeed).every(Boolean);
say(`migrations and seeds: ${seeded ? "ok" : "FAILED"}`);
if (!seeded) failed = true;

// ------------------------------------------------- what answers

const host = (url: string) => new URL(url).host;

/**
 * The body, then the three-digit status code. Asked of the host's own proxy,
 * which does not depend on public DNS, and with no redirect followed: a
 * proxy serving the wrong routes once sent every address to the Broker's 302.
 */
function curl(url: string, credentials = ""): string {
  return (
    read(
      "curl",
      [
        "-sS",
        "--max-time",
        "30",
        "--config",
        "-",
        "--resolve",
        `${host(url)}:443:127.0.0.1`,
        "-w",
        "%{http_code}",
        url,
      ],
      // The password travels on standard input, not on the command line.
      { input: `${credentials}\n` },
    ) || "000"
  );
}

/**
 * The verdict rests on a marker only that application could have put in its
 * answer, not on the code: every marker was read off a running composition.
 */
function check(
  label: string,
  url: string,
  marker: string,
  credentials?: string,
) {
  const answer = curl(url, credentials);
  const verdict = answer.slice(0, -3).includes(marker) ? "ok" : "FAILED";
  if (verdict !== "ok") failed = true;
  say(`${verdict.padEnd(7)} ${answer.slice(-3)}  ${label}`);
}

const issuer = env["BROKER_ISSUER"]!;
const mail = env["MAIL_BASE_URL"]!;
// The realm announces the issuer it was configured with (ADR-0001). No other
// realm can claim it.
check(
  "broker",
  `${issuer}/.well-known/openid-configuration`,
  `"issuer":"${issuer}"`,
);
for (const app of apps) {
  for (const { label, address, path, marker } of app.checks) {
    check(label, `${env[address]}${path}`, marker);
  }
}
check(
  "mail",
  `${mail}/`,
  "<title>Mailpit</title>",
  `user = "${env["MAILPIT_USER"]}:${env["MAILPIT_PASSWORD"]}"`,
);

function refused(label: string, url: string) {
  const code =
    read("curl", [
      "-sS",
      "--max-time",
      "30",
      "-o",
      "/dev/null",
      "-w",
      "%{http_code}",
      "--resolve",
      `${host(url)}:443:127.0.0.1`,
      url,
    ]) || "000";
  if (code !== "401") failed = true;
  say(`${(code === "401" ? "ok" : "FAILED").padEnd(7)} ${code}  ${label}`);
}
refused("mail, without the password", `${mail}/`);
refused(
  "Keycloak's Admin API, without a token",
  `https://${env["BROKER_HOST"]}/admin/realms/citsci`,
);

// Containers reach the Broker through the host's proxy over public HTTPS.
// From inside each application, this catches a firewall rule or a
// certificate the checks above cannot see.
const DISCOVERY = `
import json, sys, urllib.request
issuer = sys.argv[1]
with urllib.request.urlopen(issuer + "/.well-known/openid-configuration", timeout=15) as r:
    data = json.load(r)
sys.exit(0 if data.get("issuer") == issuer else 1)
`;
for (const app of apps) {
  const reached = docker([
    ...argsOf(app),
    "exec",
    "-T",
    app.django[0],
    "python",
    "-c",
    DISCOVERY,
    issuer,
  ]);
  if (!reached) failed = true;
  say(
    `${reached ? "ok      200" : "FAILED     "}  broker, from inside ${app.name}`,
  );
}

say(`deployed: federation ${git("rev-parse", "--short", "HEAD")}`);
for (const folder of folders) {
  say(
    `deployed: ${folder} ${git("-C", `apps/${folder}`, "rev-parse", "--short", "HEAD")}`,
  );
}

process.exit(failed ? 1 : 0);
