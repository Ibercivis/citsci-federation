// The Compose projects the deploy runs: the composition, then each
// application outside it, each with the configuration Compose rendered for it.
// Rendered once, before anything is built, and read from then on.
import { type App, EDGE, type OutsideApp, outsideApps } from "./apps.ts";
import { cmd } from "./command.ts";
import * as compose from "./compose.ts";
import { type Config, isConfig } from "./config.ts";
import type { Env } from "./env.ts";
import {
  caddyProblems,
  compositionProblems,
  outsideProblems,
} from "./rules.ts";
import type { Extra, Shell } from "./shell.ts";

export interface Project {
  readonly label: string;
  /** Its `docker compose` arguments. */
  readonly args: readonly string[];
  /** The application outside the composition it runs. None: the composition. */
  readonly app: OutsideApp | undefined;
  readonly config: Config;
}

function render(
  shell: Shell,
  args: readonly string[],
  label: string,
  extra?: Extra,
): Config {
  const text = shell.read(cmd`docker ${args} ${compose.CONFIG}`, extra);
  if (text === undefined) {
    return shell.die(`the configuration of ${label} does not render`);
  }
  const config: unknown = JSON.parse(text);
  if (!isConfig(config, (problem) => shell.say(`${label}: ${problem}`))) {
    return shell.die(
      `the configuration of ${label} is not the shape the rules read`,
    );
  }
  return config;
}

/**
 * The composition as a laptop runs it, which the rules compare staging with.
 * Rendered from the repository's .env alone, so nothing of the env file's
 * reaches it.
 */
export function renderDevelopment(shell: Shell): Config {
  return render(shell, compose.development(), "the laptop", {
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
}

/** The composition, then each application outside it, rendered. */
export function renderProjects(shell: Shell, envFile: string): Project[] {
  const project = (
    label: string,
    args: readonly string[],
    app: OutsideApp | undefined,
  ): Project => ({ label, args, app, config: render(shell, args, label) });
  return [
    project("the composition", compose.composition(envFile), undefined),
    ...outsideApps.map((app) =>
      project(app.name, compose.outside(envFile, app), app),
    ),
  ];
}

/** The project an application runs in. */
export function projectOf(projects: readonly Project[], app: App): Project {
  const found = projects.find((project) =>
    app.kind === "outside" ? project.app === app : project.app === undefined,
  );
  if (!found) throw new Error(`no project runs ${app.name}`);
  return found;
}

/**
 * The rules the tests apply to a stand-in, applied to what will run. The
 * applications' own compose files are theirs to change, so this is the only
 * place their configuration is read.
 */
export function ruleProblems(
  projects: readonly Project[],
  development: Config,
  env: Env,
  caddyfile: string,
): string[] {
  const composition = projects.find((project) => project.app === undefined);
  if (!composition) throw new Error("no project runs the composition");
  const outside = projects.filter((project) => project.app !== undefined);
  return [
    ...compositionProblems(development, composition.config, env),
    ...outside.flatMap((project) =>
      project.app ? outsideProblems(project.app, project.config, env) : [],
    ),
    ...caddyProblems(
      caddyfile,
      composition.config,
      outside.map((project) => project.config),
    ),
  ];
}

export function build(shell: Shell, projects: readonly Project[]) {
  shell.say("building");
  for (const { label, args } of projects) {
    shell.must(
      cmd`docker ${args} build`,
      `the images of ${label} could not be built`,
    );
  }
}

export function wipe(shell: Shell, projects: readonly Project[]) {
  shell.say("reset: deleting every database");
  for (const { label, args, app } of projects.toReversed()) {
    const all = app === undefined ? ["--profile", "*"] : [];
    shell.must(
      cmd`docker ${args} ${all} down -v --remove-orphans`,
      `the reset of ${label} failed`,
    );
  }
}

/**
 * What bind-mounts the checkout is made again, and `up` leaves the rest
 * running unless its image or configuration changed: a database or Keycloak
 * the deploy did not change keeps running, and so does sign-in.
 */
export function start(shell: Shell, projects: readonly Project[]) {
  // The proxy reaches the applications outside the composition over this one
  // network. It outlives every project, so a reset leaves it.
  if (!shell.succeeds(cmd`docker network inspect ${EDGE}`)) {
    shell.must(
      cmd`docker network create ${EDGE}`,
      `the network ${EDGE} could not be made`,
    );
  }

  shell.say("starting");
  for (const { label, args, config } of projects) {
    // Named, because `--force-recreate` naming none makes every container
    // again. First, so that the second `up` finds them current.
    const mounting = compose.bindMounting(config);
    if (mounting.length > 0) {
      shell.must(
        cmd`docker ${args} up -d --no-build --force-recreate --wait ${mounting}`,
        `${label} did not start`,
      );
    }
    shell.must(
      cmd`docker ${args} up -d --no-build --wait`,
      `${label} did not start`,
    );
  }
}
