// deploy.ts as the host runs it, in a small repository of its own. `docker`
// and `curl` are stubs: `docker` writes down each call, and answers `config`
// with a configuration really rendered from the example env file. What is
// tested here is what only a run can show: what is refused before docker
// runs, the order of what runs, and what reaches the public output.
import { execFileSync, spawnSync } from "node:child_process";
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { apps, folderOf, outsideApps } from "../apps.ts";
import { bindMounting } from "../compose.ts";
import type { Config } from "../config.ts";
import {
  goodEnv,
  goodEnvLines,
  pinnedNodeHost,
  renderAll,
  ROOT,
  scratch,
  withValue,
  writeEnv,
} from "./fixtures.ts";

const work = scratch();
const host = join(work, "host");
const bin = join(work, "bin");
const configs = join(work, "configs");
const calls = join(work, "docker-calls");
const env = goodEnv();
const good = writeEnv(join(work, "good.env"), goodEnvLines());
const nodeHost = pinnedNodeHost(work);

/** The variables of the sandbox's git, and none of the checkout's own. */
const gitEnv = (): NodeJS.ProcessEnv => ({
  ...Object.fromEntries(
    Object.entries(process.env).filter(
      ([name]) => !name.startsWith("GIT_") && name !== "NODE_OPTIONS",
    ),
  ),
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_CONFIG_SYSTEM: "/dev/null",
  GIT_AUTHOR_NAME: "check",
  GIT_AUTHOR_EMAIL: "check@example.invalid",
  GIT_COMMITTER_NAME: "check",
  GIT_COMMITTER_EMAIL: "check@example.invalid",
});

const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", args, {
    cwd,
    env: gitEnv(),
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();

const DOCKER = `#!/bin/sh
# One record per line, so a multi-line -c script stays greppable.
printf '%s\\n' "$(printf '%s' "$*" | tr '\\n' ' ')" >>"$DOCKER_LOG"
case "$*" in
  *" config --format json")
    name=$(printf '%s' "$*" | sed -n 's|.*deploy/compose\\.\\([a-z]*\\)\\.yaml.*|\\1|p')
    [ -n "$name" ] || name=development
    [ "\${PUBLISHED-}" != "$name" ] || name=$name-published
    [ "\${UNREADABLE-}" != "$name" ] || { printf '{"x": "%s" ' "$UNREADABLE_VALUE"; exit 0; }
    [ "\${MISSHAPEN-}" != "$name" ] || { printf '{"name": "citsci-staging", "services": {"proxy": {"volumes": ["%s:/x"]}}}' "$UNREADABLE_VALUE"; exit 0; }
    cat "$DOCKER_STUB_CONFIGS/$name.json" ;;
  *" build") [ "\${FAIL_BUILD-0}" = 0 ] || exit 1 ;;
  *"network inspect"*) exit 1 ;;
  *set_password*) cat >"$DOCKER_LOG.password-stdin" ;;
  *'call_command("seed_local"'*) cat >"$DOCKER_LOG.seed-stdin" ;;
  *openid-configuration*) [ "\${FAIL_BROKER_EXEC-0}" = 0 ] || exit 1 ;;
  *"manage.py shell"*) echo "\${ACCOUNTS-3}" ;;
esac
`;

// Stands in for the host's proxy: every address gives every marker back.
const CURL = `#!/bin/sh
if [ "\${FAIL_CURL-0}" != 0 ]; then
  printf 'curl: (60) SSL certificate problem for %s\\n' "$*" >&2
  printf 000
  exit 60
fi
case "$*" in
  *"-o /dev/null"*) printf 401 ;;
  *) printf '%s200' "$CURL_BODY" ;;
esac
`;

const CURL_BODY = [
  `"issuer":"${env["BROKER_ISSUER"]}"`,
  "<title>Mailpit</title>",
  ...apps.flatMap((app) => app.checks.map((check) => check.marker)),
].join("");

// The deploy.sh of a commit from before deploy.ts, once it has checked its
// commit out: it writes down what it was given, and frees the lock at its end.
const OLD_DEPLOY_SH = `#!/bin/sh
cd "$(dirname -- "$0")/.."
printf '%s\\n' "$*" "\${DEPLOY_LOG:+log}" >"$DEPLOY_SH_CALLS"
rmdir deploy/logs/lock
`;
const deployShCalls = join(work, "deploy-sh-calls");
const checkoutList = join(work, "checkout-list");

let beforeDeploy: string;
let beforeDeployTs: string;

beforeAll(async () => {
  // The configuration the stub hands back, rendered for real.
  mkdirSync(configs);
  const rendered = await renderAll(good);
  const write = (name: string, text: string | undefined) => {
    if (!text) throw new Error(`${name} does not render`);
    writeFileSync(join(configs, `${name}.json`), text);
  };
  write("development", rendered.development);
  write("staging", rendered.staging);
  outsideApps.forEach((app, index) => {
    write(app.name, rendered.outside[index]);
    const published = JSON.parse(rendered.outside[index]!);
    published.services[app.django[0]].ports = [
      { mode: "ingress", target: 8000 },
    ];
    write(`${app.name}-published`, JSON.stringify(published));
  });

  mkdirSync(bin);
  writeFileSync(join(bin, "docker"), DOCKER);
  writeFileSync(join(bin, "curl"), CURL);
  chmodSync(join(bin, "docker"), 0o755);
  chmodSync(join(bin, "curl"), 0o755);

  // The repository the host deploys from.
  git(work, "init", "-q", "--bare", "-b", "main", "origin.git");
  git(work, "clone", "-q", join(work, "origin.git"), "host");
  git(host, "checkout", "-q", "-b", "main");
  mkdirSync(join(host, "deploy"));
  mkdirSync(join(host, "scripts"));
  // Every module deploy.ts imports, which is every one but itself.
  const modules = readdirSync(join(ROOT, "deploy"))
    .filter((name) => name.endsWith(".ts") && name !== "deploy.ts")
    .map((name) => `deploy/${name}`);
  for (const file of [
    ...modules,
    "deploy/ssh-command.sh",
    "deploy/Caddyfile.staging",
    ".env",
  ]) {
    copyFileSync(join(ROOT, file), join(host, file));
  }
  writeFileSync(join(host, "package.json"), '{ "type": "module" }\n');
  // The checkouts are made below. The stub writes down what it was handed.
  writeFileSync(
    join(host, "scripts/checkout-apps.sh"),
    '#!/bin/sh\n[ "$1" = --stdin ] || exit 2\ncat >"$CHECKOUT_LIST"\n',
  );
  chmodSync(join(host, "scripts/checkout-apps.sh"), 0o755);
  writeFileSync(
    join(host, ".gitignore"),
    ".env.staging\ndeploy/logs/\napps/\n",
  );
  git(host, "add", "-A");
  git(host, "commit", "-q", "-m", "before deploy/ was complete");
  beforeDeploy = git(host, "rev-parse", "HEAD");
  // What a revert past deploy.ts would leave: a deploy.sh, and no deploy.ts.
  writeFileSync(join(host, "deploy/deploy.sh"), OLD_DEPLOY_SH);
  chmodSync(join(host, "deploy/deploy.sh"), 0o755);
  git(host, "add", "-A");
  git(host, "commit", "-q", "-m", "before deploy.ts");
  beforeDeployTs = git(host, "rev-parse", "HEAD");
  for (const file of [
    "deploy/deploy.ts",
    "deploy/deploy.sh",
    "deploy/node.sh",
  ]) {
    copyFileSync(join(ROOT, file), join(host, file));
  }
  git(host, "add", "-A");
  git(host, "commit", "-q", "-m", "main");
  git(host, "push", "-q", "origin", "main");
  git(host, "checkout", "-q", "-b", "side");
  writeFileSync(join(host, "side.txt"), "side\n");
  git(host, "add", "-A");
  git(host, "commit", "-q", "-m", "side");
  git(host, "push", "-q", "origin", "side");
  git(host, "checkout", "-q", "main");

  // Every application's repositories, at their `federation`.
  git(work, "init", "-q", "--bare", "-b", "federation", "app.git");
  git(work, "clone", "-q", join(work, "app.git"), "app");
  writeFileSync(join(work, "app", "README"), "an application\n");
  git(join(work, "app"), "add", "-A");
  git(join(work, "app"), "commit", "-q", "-m", "app");
  git(join(work, "app"), "push", "-q", "origin", "HEAD:federation");
  for (const { folder } of apps.flatMap((app) => app.repositories)) {
    git(
      work,
      "clone",
      "-q",
      "--branch",
      "federation",
      join(work, "app.git"),
      join(host, "apps", folder),
    );
  }
});

interface Outcome {
  readonly status: number | null;
  /** What a public workflow log would show. */
  readonly out: string;
  /** Each call made of docker, one per line. */
  readonly docker: string[];
}

function deploy(
  args: string[],
  extra: Record<string, string> = {},
  [command, ...entry]: readonly [string, ...string[]] = [
    process.execPath,
    join(host, "deploy/deploy.ts"),
  ],
): Outcome {
  writeFileSync(calls, "");
  const result = spawnSync(command, [...entry, ...args], {
    cwd: work,
    encoding: "utf8",
    env: {
      ...gitEnv(),
      ...nodeHost,
      PATH: `${bin}:${nodeHost.PATH}`,
      DOCKER_LOG: calls,
      DOCKER_STUB_CONFIGS: configs,
      DEPLOY_SH_CALLS: deployShCalls,
      CHECKOUT_LIST: checkoutList,
      CURL_BODY,
      ...extra,
    },
  });
  return {
    status: result.status,
    out: result.stdout + result.stderr,
    docker: readFileSync(calls, "utf8").split("\n").filter(Boolean),
  };
}

/** What the latest deploy wrote to its private log. */
function newestLog(): string {
  const [latest] = readdirSync(join(host, "deploy/logs"))
    .filter((name) => name.endsWith(".log"))
    .map((name) => join(host, "deploy/logs", name))
    .toSorted((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs);
  return latest === undefined ? "" : readFileSync(latest, "utf8");
}

/** The index of the first call matching, or -1. */
const first = (lines: string[], pattern: RegExp) =>
  lines.findIndex((l) => pattern.test(l));
const last = (lines: string[], pattern: RegExp) =>
  lines.findLastIndex((l) => pattern.test(l));

const BUILD = / build$/;
const UP = / up -d --no-build --wait$/;
const RECREATE = / up -d --no-build --force-recreate --wait (.+)$/;
const STARTS = / up -d /;
const DOWN = / down -v --remove-orphans$/;

/** A run as a refusal would be judged. */
function tried(args: string[], extra?: Record<string, string>) {
  const { status, out, docker } = deploy(args, extra);
  return { refused: status !== 0, out, docker };
}

/** A refusal: the run fails, says why, and docker never ran. */
const refusal = (message: string) => ({
  refused: true,
  out: expect.stringContaining(message),
  docker: [],
});

describe("a deploy refuses, before docker runs anything,", () => {
  it("a missing env file", () => {
    expect(tried(["--env", join(work, "none.env")])).toEqual(
      refusal("no env file"),
    );
  });

  it("an env file others can read", () => {
    const file = writeEnv(join(work, "readable.env"), goodEnvLines());
    chmodSync(file, 0o640);
    expect(tried(["--env", file])).toEqual(refusal("not private"));
  });

  it("an env file others can write", () => {
    const file = writeEnv(join(work, "writable.env"), goodEnvLines());
    chmodSync(file, 0o620);
    expect(tried(["--env", file])).toEqual(refusal("not private"));
  });

  // Judged by its target, and so refused for the value it carries, which is
  // only reached once the mode has passed.
  it("a symlinked env file, for what it holds", () => {
    const target = writeEnv(
      join(work, "target.env"),
      withValue("BROKER_MODE", "production"),
    );
    symlinkSync(target, join(work, "linked.env"));
    expect(tried(["--env", join(work, "linked.env")])).toEqual(
      refusal("BROKER_MODE has to be demo"),
    );
  });

  // --reset is there because that is when a late refusal would cost the data.
  it("an env file with a problem", () => {
    const file = writeEnv(
      join(work, "bad.env"),
      withValue("KEYCLOAK_ADMIN_PASSWORD", "admin"),
    );
    expect(tried(["--env", file, "--reset"])).toEqual(
      refusal("KEYCLOAK_ADMIN_PASSWORD is too short"),
    );
  });

  it("an unknown option", () => {
    expect(tried(["--wat"])).toEqual(refusal("usage"));
  });

  it("a branch off main", () => {
    expect(tried(["--env", good, "--ref", "side", "--reset"])).toEqual(
      refusal("not on main"),
    );
  });

  it("a commit off main", () => {
    expect(
      tried([
        "--env",
        good,
        "--ref",
        git(host, "rev-parse", "side"),
        "--reset",
      ]),
    ).toEqual(refusal("not on main"));
  });

  it("an unknown ref", () => {
    expect(tried(["--env", good, "--ref", "nowhere"])).toEqual(
      refusal("no such commit"),
    );
  });

  it("a commit from before deploy/ was complete", () => {
    expect(tried(["--env", good, "--ref", beforeDeploy])).toEqual(
      refusal("from before deploy/ was complete"),
    );
  });

  it("a checkout with local changes", () => {
    writeFileSync(join(host, "edited.txt"), "left behind\n");
    try {
      expect(tried(["--env", good])).toEqual(refusal("local changes"));
    } finally {
      rmSync(join(host, "edited.txt"));
    }
  });

  it("an application with local changes", () => {
    const [app] = outsideApps;
    const file = join(host, "apps", folderOf(app!), "edited.txt");
    writeFileSync(file, "left behind\n");
    try {
      expect(tried(["--env", good, "--reset"])).toEqual(
        refusal(`${folderOf(app!)} is not at origin/federation`),
      );
    } finally {
      rmSync(file);
    }
  });

  it("a second deploy, and leaves the first one's lock", () => {
    const lock = join(host, "deploy/logs/lock");
    mkdirSync(lock, { recursive: true });
    try {
      expect(tried(["--env", good])).toEqual(
        refusal("another deploy is running"),
      );
      expect(existsSync(lock)).toBe(true);
    } finally {
      rmSync(lock, { recursive: true });
    }
  });
});

describe("a deploy", () => {
  it("refuses an application that publishes a port, before building", () => {
    const [app] = outsideApps;
    const { status, out, docker } = deploy(["--env", good], {
      PUBLISHED: app!.name,
    });
    expect(status).not.toBe(0);
    expect(out).toContain(`${app!.name}: ${app!.django[0]} publishes a port`);
    expect(
      docker.filter(
        (line) => BUILD.test(line) || STARTS.test(line) || / down /.test(line),
      ),
    ).toEqual([]);
  });

  describe("without --reset", () => {
    let outcome: Outcome;
    beforeAll(() => {
      outcome = deploy(["--env", good]);
    });

    it("succeeds", () => {
      expect(outcome.out).not.toContain("FAILED");
      expect(outcome.status).toBe(0);
    });

    it("builds every project, then starts every project", () => {
      const { docker } = outcome;
      expect(docker.filter((line) => BUILD.test(line))).toHaveLength(
        outsideApps.length + 1,
      );
      expect(docker.filter((line) => UP.test(line))).toHaveLength(
        outsideApps.length + 1,
      );
      for (const app of outsideApps) {
        expect(
          docker.some((l) => l.includes(`compose.${app.name}.yaml up -d`)),
        ).toBe(true);
      }
      expect(last(docker, BUILD)).toBeLessThan(first(docker, STARTS));
    });

    // A running container keeps a file the checkout replaced. Recreating
    // anything else would only stop it: a database, or Keycloak and sign-in.
    it("makes again what bind-mounts the checkout, and only that, before the rest", () => {
      const { docker } = outcome;
      const projects = ["staging", ...outsideApps.map((app) => app.name)];
      for (const name of projects) {
        const config = JSON.parse(
          readFileSync(join(configs, `${name}.json`), "utf8"),
        ) as Config;
        const ofIt = (line: string) =>
          name === "staging"
            ? line.includes("deploy/compose.staging.yaml up ")
            : line.includes(`deploy/compose.${name}.yaml up `);
        const recreate = docker.findIndex(
          (line) => ofIt(line) && RECREATE.test(line),
        );
        expect(docker[recreate]?.match(RECREATE)?.[1]?.split(" ")).toEqual(
          bindMounting(config),
        );
        expect(recreate).toBeLessThan(
          docker.findIndex((line) => ofIt(line) && UP.test(line)),
        );
      }
      const recreated = docker
        .flatMap((line) => line.match(RECREATE)?.[1]?.split(" ") ?? [])
        .filter((service) => /keycloak|db$|redis|mailpit/.test(service));
      expect(recreated).toEqual([]);
    });

    it("checks out every application's repositories, and only those", () => {
      expect(readFileSync(checkoutList, "utf8")).toBe(
        apps
          .flatMap((app) => app.repositories)
          .map(({ folder, remote }) => `${folder}|${remote}\n`)
          .join(""),
      );
    });

    it("makes the network the proxy joins before starting it", () => {
      const { docker } = outcome;
      const network = first(docker, /^network create citsci-staging-edge$/);
      expect(network).toBeGreaterThan(-1);
      expect(network).toBeLessThan(first(docker, UP));
    });

    it("keeps the data, and seeds nothing that has accounts", () => {
      expect(outcome.docker.filter((line) => / down /.test(line))).toEqual([]);
      expect(
        outcome.docker.filter((line) => line.includes("seed_local")),
      ).toEqual([]);
    });

    it("checks the Broker from inside every application", () => {
      for (const app of apps) {
        expect(outcome.out).toContain(
          `ok      200  broker, from inside ${app.name}`,
        );
      }
    });

    it("shows no value of the env file, and no path on the server", () => {
      const shown = Object.entries(env).filter(
        ([name, value]) =>
          !/_CLIENT_ID$|^BROKER_MODE$|^COMPOSE_PROFILES$|^SMTP_|^MAILPIT_USER$|^STAGING_PROXY_PORT$/.test(
            name,
          ) && outcome.out.includes(value),
      );
      expect(shown.map(([name]) => name)).toEqual([]);
      expect(outcome.out).not.toContain(work);
    });

    it("frees the lock", () => {
      expect(existsSync(join(host, "deploy/logs/lock"))).toBe(false);
    });
  });

  describe("with --reset", () => {
    let outcome: Outcome;
    const seedPassword = env["SEED_PASSWORD"]!;
    beforeAll(() => {
      rmSync(`${calls}.seed-stdin`, { force: true });
      rmSync(`${calls}.password-stdin`, { force: true });
      outcome = deploy(["--env", good, "--reset"], { ACCOUNTS: "0" });
    });

    it("succeeds", () => {
      expect(outcome.status).toBe(0);
    });

    it("wipes every project, after every build", () => {
      const { docker } = outcome;
      expect(docker.filter((line) => DOWN.test(line))).toHaveLength(
        outsideApps.length + 1,
      );
      expect(docker.some((line) => line.includes("--profile * down -v"))).toBe(
        true,
      );
      expect(last(docker, BUILD)).toBeLessThan(first(docker, DOWN));
    });

    it("seeds every empty application", () => {
      for (const app of apps) {
        expect(
          outcome.docker.some(
            (line) =>
              line.includes(
                `exec -T ${app.django[0]} python manage.py shell -c`,
              ) && line.includes("seed_local"),
          ),
        ).toBe(true);
      }
    });

    it("gives the seed its password on standard input, never on a command line", () => {
      expect(
        outcome.docker.filter((line) => line.includes(seedPassword)),
      ).toEqual([]);
      expect(readFileSync(`${calls}.seed-stdin`, "utf8")).toBe(seedPassword);
    });

    // Their seeds set a password of their own.
    it("replaces the password of what is seeded outside, in the seed's transaction", () => {
      expect(readFileSync(`${calls}.password-stdin`, "utf8")).toBe(
        seedPassword,
      );
      for (const app of outsideApps) {
        expect(
          outcome.docker.some((line) =>
            new RegExp(
              `compose\\.${app.name}\\.yaml exec -T .*transaction\\.atomic\\(\\).*call_command\\("seed_local"\\).*set_password`,
            ).test(line),
          ),
        ).toBe(true);
      }
    });
  });

  it("whose build fails stops and wipes nothing", () => {
    const { status, docker } = deploy(["--env", good, "--reset"], {
      FAIL_BUILD: "1",
    });
    expect(status).not.toBe(0);
    expect(
      docker.filter((line) => STARTS.test(line) || / down /.test(line)),
    ).toEqual([]);
  });

  it("whose address check fails says so, and keeps curl's words in the private log", () => {
    const { status, out } = deploy(["--env", good], { FAIL_CURL: "1" });
    expect(status).not.toBe(0);
    expect(out).not.toContain("SSL certificate problem");
    expect(newestLog()).toContain("SSL certificate problem");
  });

  // Whatever the deploy did not expect goes where curl's words go: an error
  // can quote what it was reading, and what it reads holds the env file.
  it("that fails in a way it did not expect keeps the error in the private log", () => {
    const value = goodEnv()["SEED_PASSWORD"]!;
    const { status, out } = deploy(["--env", good], {
      UNREADABLE: "staging",
      UNREADABLE_VALUE: value,
    });
    expect(status).not.toBe(0);
    expect(out).toContain("deploy: FAILED. The full output is in deploy/logs/");
    expect(out).not.toMatch(/SyntaxError|JSON/);
    expect(out).not.toContain(value.slice(0, 8));
    expect(newestLog()).toMatch(/SyntaxError/);
  });

  // A field rendered in another shape would read as missing, and a rule that
  // finds nothing to refuse passes.
  it("refuses a configuration rendered in a shape the rules do not read, before building", () => {
    const value = goodEnv()["SEED_PASSWORD"]!;
    const { status, out, docker } = deploy(["--env", good], {
      MISSHAPEN: "staging",
      UNREADABLE_VALUE: value,
    });
    expect(status).not.toBe(0);
    expect(out).toContain(
      "the composition: the configuration.services.proxy.volumes[0] is not an object",
    );
    expect(out).not.toContain(value.slice(0, 8));
    expect(docker.filter((line) => BUILD.test(line))).toEqual([]);
  });

  it("that cannot reach the Broker from inside an application says so", () => {
    const { status, out } = deploy(["--env", good], { FAIL_BROKER_EXEC: "1" });
    expect(status).not.toBe(0);
    expect(out).toMatch(/FAILED .*broker, from inside/);
  });
});

// Each deploy.sh deploys only a commit with a deploy.sh, and each deploy.ts
// only one it can hand to a deploy.ts or a deploy.sh. So the workflow can move
// staging either way, and nobody has to on the host.
describe("between deploy.sh and deploy.ts", () => {
  const lock = join(host, "deploy/logs/lock");
  const viaDeploySh = () => ["sh", join(host, "deploy/deploy.sh")] as const;

  it("a revert past deploy.ts is deployed by its own deploy.sh", () => {
    rmSync(deployShCalls, { force: true });
    try {
      const { status, docker } = deploy([
        "--env",
        good,
        "--ref",
        beforeDeployTs,
        "--reset",
      ]);
      expect(status).toBe(0);
      expect(readFileSync(deployShCalls, "utf8")).toBe(
        `--env-file ${good} --ref ${beforeDeployTs} --reset\nlog\n`,
      );
      expect(docker).toEqual([]);
      expect(existsSync(lock)).toBe(false);
    } finally {
      git(host, "checkout", "-q", "main");
    }
  });

  // As the deploy.sh from before deploy.ts runs it, after its checkout.
  it("the deploy.sh of a commit with deploy.ts deploys with deploy.ts", () => {
    mkdirSync(lock, { recursive: true });
    const parentLog = join(host, "deploy/logs/from-deploy-sh.log");
    const { status, out, docker } = deploy(
      ["--env-file", good, "--ref", "main"],
      { DEPLOY_LOG: parentLog },
      viaDeploySh(),
    );
    expect(out).not.toContain("FAILED");
    expect(status).toBe(0);
    expect(docker.some((line) => BUILD.test(line))).toBe(true);
    // The deploy.sh before it checked the commit out: nothing fetches it again,
    // and the deploy stays in the log that one started.
    expect(readFileSync(parentLog, "utf8")).toContain("deployed: federation");
    expect(existsSync(lock)).toBe(false);
  });

  // The first deploy from the workflow installs Node here, and what node.sh
  // says names the deploy user's home.
  it("deploy.sh keeps what the Node install says in the private log", () => {
    const home = join(work, "no-node-home");
    writeFileSync(home, "a file, so nothing can be made under it\n");
    const { status, out, docker } = deploy(
      ["--env-file", good],
      { XDG_DATA_HOME: home },
      viaDeploySh(),
    );
    expect(status).not.toBe(0);
    expect(docker).toEqual([]);
    expect(out).toContain("deploy: FAILED. The full output is in deploy/logs/");
    expect(out).not.toContain(home);
    expect(newestLog()).toContain(home);
  });

  it("deploy.sh run by hand leaves a lock it did not inherit", () => {
    mkdirSync(lock, { recursive: true });
    try {
      expect(deploy(["--env-file", good], {}, viaDeploySh())).toMatchObject({
        status: 1,
        out: expect.stringContaining("another deploy is running"),
        docker: [],
      });
      expect(existsSync(lock)).toBe(true);
    } finally {
      rmSync(lock, { recursive: true });
    }
  });
});
